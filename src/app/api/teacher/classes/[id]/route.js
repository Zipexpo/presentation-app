import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { connectToDB } from '@/lib/db';
import Class from '@/models/Class';
import User from '@/models/User';
import ProjectSubmission from '@/models/ProjectSubmission';
import bcrypt from 'bcryptjs';
import { tempPassword } from '@/lib/tempPassword';
import { normalizeDob, hashDob, publicActivation } from '@/lib/activation';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Roster files can spell the same name with different bytes (Vietnamese exported on macOS is NFD,
// stray double spaces), so names are compared cleaned and only real spelling changes count.
const cleanName = (value) => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();

export async function GET(request, { params }) {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'teacher') {
        return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 401 });
    }

    await connectToDB();
    const { id } = await params;
    // The sign-in fields are read to work out each student's activation status; only that
    // summary goes out, never password or code hashes.
    const classData = await Class.findOne({ _id: id, teacherId: session.user.id })
        .populate('students', 'name email studentId accountCreationEmailSent role accounts activation password mustChangePassword emailVerified');

    if (!classData) {
        return NextResponse.json({ error: 'Không tìm thấy lớp học.' }, { status: 404 });
    }

    const out = classData.toObject();
    out.students = classData.students.map((s) => ({
        _id: s._id,
        name: s.name,
        email: s.email,
        studentId: s.studentId,
        accountCreationEmailSent: s.accountCreationEmailSent,
        activation: publicActivation(s),
    }));
    return NextResponse.json(out);
}

// Import Students (CSV)
export async function POST(request, { params }) {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'teacher') {
        return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 401 });
    }

    try {
        const { students } = await request.json(); // Array of { name, email, studentId, birthday }
        if (!students || !Array.isArray(students)) {
            return NextResponse.json({ error: 'Dữ liệu không hợp lệ.' }, { status: 400 });
        }

        await connectToDB();
        const { id } = await params;
        const classDoc = await Class.findOne({ _id: id, teacherId: session.user.id });
        if (!classDoc) return NextResponse.json({ error: 'Không tìm thấy lớp học.' }, { status: 404 });

        const addedStudentIds = [];
        const renamed = [];
        const errors = [];
        const { sendAccountCreationEmail } = await import('@/lib/email');

        for (const student of students) {
            const name = cleanName(student.name);
            if (!student.email || !name) {
                errors.push({ student, error: 'Thiếu email hoặc họ tên.' });
                continue;
            }

            const email = student.email.trim().toLowerCase();
            const studentId = student.studentId ? String(student.studentId).trim() : null;

            // The birthday is the student's default activation code (/activate), stored hashed.
            const rawBirthday = student.birthday ? String(student.birthday).trim() : '';
            const dob = rawBirthday ? normalizeDob(rawBirthday) : null;
            if (rawBirthday && !dob) {
                errors.push({
                    student: { email, name },
                    error: `Không đọc được ngày sinh "${rawBirthday}" (cần dạng DD/MM/YYYY): sinh viên này chưa tự kích hoạt được cho tới khi sửa ngày sinh hoặc được cấp mã kích hoạt.`,
                });
            }

            // 1. Check if user exists. Student ID is the roster's identity key, so it wins over email,
            // but a row whose ID and email belong to two different accounts is ambiguous: skip it.
            const matches = await User.find({
                $or: [
                    { email: email },
                    ...(studentId ? [{ studentId: studentId }] : [])
                ]
            });
            const byStudentId = studentId ? matches.find(u => u.studentId === studentId) : undefined;
            const byEmail = matches.find(u => u.email === email);
            if (byStudentId && byEmail && byStudentId !== byEmail) {
                errors.push({
                    student: { email, name },
                    error: `Bỏ qua: MSSV ${studentId} thuộc tài khoản ${byStudentId.email}, còn email này thuộc một tài khoản khác.`,
                });
                continue;
            }
            let user = byStudentId || byEmail;

            // 2. If not, create
            if (!user) {
                // Auto-create
                // A random temporary password, emailed to the student and changed on first login.
                // It used to be 'p!' + birthday or 'p!' + MSSV + 'temp', which anyone who knows a
                // classmate's MSSV or birthday could type to take the account over.
                const rawPassword = tempPassword();

                const hashedPassword = await bcrypt.hash(rawPassword, 10);

                try {
                    user = await User.create({
                        name: name,
                        email: email,
                        username: email, // Use email as username
                        studentId: studentId,
                        password: hashedPassword,
                        role: 'student',
                        profileCompleted: true,
                        mustChangePassword: true,
                        emailVerified: true, // Auto-verify imported students
                        accountCreationEmailSent: false, // Default to false
                        ...(dob ? { activation: { dobHash: await hashDob(dob) } } : {}),
                    });

                    // Add delay to prevent rate limiting (2 req/sec -> 500ms+ delay)
                    await delay(600);

                    // Send Email
                    const emailResult = await sendAccountCreationEmail(email, student.name, rawPassword, session.user.name);

                    if (emailResult.success) {
                        user.accountCreationEmailSent = true;
                        await user.save();
                    } else {
                        console.error(`Failed to send email to ${email}: ${emailResult.error}`);
                        // Don't fail the import, but surface the reason so the
                        // teacher knows why the student got no email.
                        errors.push({
                            student: { email, name },
                            error: 'Đã tạo tài khoản nhưng không gửi được email: ' + emailResult.error,
                        });
                    }

                } catch (createErr) {
                    errors.push({ student, error: 'Không tạo được tài khoản: ' + createErr.message });
                    continue;
                }
            } else {
                // If existing user, update studentId if needed
                if (studentId && !user.studentId) {
                    user.studentId = studentId;
                    await user.save();
                }

                // Re-importing is also how a wrong birthday gets corrected. It only matters until
                // the account is first claimed: after that the birthday no longer activates anything.
                if (dob && user.role === 'student') {
                    await User.updateOne({ _id: user._id }, { $set: { 'activation.dobHash': await hashDob(dob) } });
                }

                // Re-uploading a corrected roster is how teachers fix misspelled names, so the file's
                // name wins for the account holding this Student ID.
                if (studentId && cleanName(user.name) !== name) {
                    if (user.studentId !== studentId) {
                        errors.push({
                            student: { email, name },
                            error: `Không cập nhật tên: tài khoản này có MSSV ${user.studentId}, không phải ${studentId}.`,
                        });
                    } else if (user.role !== 'student') {
                        errors.push({
                            student: { email, name },
                            error: `Không cập nhật tên: ${user.email} là tài khoản ${user.role === 'admin' ? 'quản trị viên' : 'giảng viên'}, không phải sinh viên.`,
                        });
                    } else {
                        // Project groups keep their own copy of each member's name, and "Add Me" leaves
                        // the copy's studentId empty, so fix copies by either key. Copies go first: if
                        // the account update then fails, a retry still sees the old name and redoes both.
                        for (const [key, value] of Object.entries({ studentId, email: user.email })) {
                            if (!value) continue; // an empty key would match every copy lacking it
                            await ProjectSubmission.updateMany(
                                { [`members.${key}`]: value },
                                { $set: { 'members.$[m].name': name } },
                                { arrayFilters: [{ [`m.${key}`]: value }] }
                            );
                        }
                        await User.updateOne({ _id: user._id }, { $set: { name } });
                        renamed.push({ studentId, from: user.name, to: name });
                    }
                }
            }

            // 3. Add to Class
            if (!classDoc.students.includes(user._id)) {
                classDoc.students.push(user._id);
                addedStudentIds.push(user._id);
            }
        }

        await classDoc.save();

        return NextResponse.json({
            success: true,
            addedCount: addedStudentIds.length,
            renamed,
            errors
        });

    } catch (error) {
        console.error('Import error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}

export async function PUT(request, { params }) {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'teacher') {
        return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 401 });
    }

    try {
        const { name } = await request.json();
        if (!name || !name.trim()) {
            return NextResponse.json({ error: 'Vui lòng nhập tên.' }, { status: 400 });
        }

        await connectToDB();
        const { id } = await params;

        const updatedClass = await Class.findOneAndUpdate(
            { _id: id, teacherId: session.user.id },
            { name: name.trim() },
            { new: true }
        );

        if (!updatedClass) {
            return NextResponse.json({ error: 'Không tìm thấy lớp học.' }, { status: 404 });
        }

        return NextResponse.json(updatedClass);
    } catch (error) {
        console.error('Update class error:', error);
        return NextResponse.json({ error: 'Lỗi máy chủ. Vui lòng thử lại.' }, { status: 500 });
    }
}
