// Linked from the Google OAuth consent screen (Branding > Privacy policy link): Google requires a
// public privacy policy before an external app can be published. Keep it in step with what the
// app actually stores; /privacy is listed in publicRoutes in src/middleware.js.

export const metadata = {
  title: 'Chính sách quyền riêng tư – PresentX',
  description: 'PresentX lưu dữ liệu gì, dùng vào việc gì và ai được xem.',
};

const UPDATED = '04/12/2026';

function Section({ title, children }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-slate-700">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <article className="ui-panel px-5 py-8 sm:px-10 sm:py-10">
        <header className="border-b border-slate-200/70 pb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Chính sách quyền riêng tư</h1>
          <p className="mt-1.5 text-sm text-slate-500">Privacy Policy · Cập nhật {UPDATED}</p>
          <p className="mt-5 leading-relaxed text-slate-700">
            PresentX là ứng dụng giúp giảng viên và sinh viên quản lý lớp học, nộp đồ án, tổ chức buổi
            thuyết trình và đánh giá. Trang này nói rõ ứng dụng lưu dữ liệu gì, dùng vào việc gì và ai
            được xem.
          </p>
        </header>

        <Section title="Dữ liệu ứng dụng lưu">
          <ul className="list-disc space-y-2 pl-5 marker:text-slate-400">
            <li>
              Thông tin tài khoản: họ tên, email, MSSV, vai trò (sinh viên, giảng viên, quản trị viên),
              trường, khoa và khoá nếu bạn khai báo.
            </li>
            <li>
              Ngày sinh trong danh sách lớp do giảng viên nhập, chỉ dùng để bạn kích hoạt tài khoản.
              Ứng dụng lưu ngày sinh ở dạng băm một chiều (hash), không lưu ở dạng đọc được.
            </li>
            <li>Mật khẩu (nếu có) và mã kích hoạt, cũng chỉ lưu ở dạng băm.</li>
            <li>
              Tài khoản Google bạn liên kết: mã định danh tài khoản và địa chỉ email. Với một số cách
              liên kết, ứng dụng lưu thêm mã truy cập do Google cấp.
            </li>
            <li>
              Nội dung học tập: thông tin nhóm và đồ án, các đường dẫn và hình ảnh bạn nộp, câu trả lời
              và nhận xét trong buổi thuyết trình, đánh giá chéo và kết quả đánh giá.
            </li>
            <li>Lịch sử kích hoạt, liên kết, gỡ liên kết và khoá tài khoản: ai thực hiện và lúc nào.</li>
          </ul>
        </Section>

        <Section title="Dữ liệu từ Google">
          <p>
            Khi bạn đăng nhập bằng Google, ứng dụng chỉ xin các quyền cơ bản (openid, email, profile)
            để biết tài khoản Google nào đang đăng nhập. Ứng dụng không truy cập Gmail, Google Drive,
            danh bạ hay dữ liệu Google nào khác, và chỉ dùng dữ liệu nhận từ Google để đăng nhập.
          </p>
        </Section>

        <Section title="Mục đích sử dụng">
          <p>
            Dữ liệu chỉ dùng để vận hành ứng dụng: đăng nhập, quản lý lớp, nhận bài nộp, tổ chức buổi
            thuyết trình, đánh giá và gửi email liên quan đến tài khoản. Ứng dụng không bán dữ liệu,
            không dùng dữ liệu để quảng cáo và không dùng công cụ phân tích hay cookie theo dõi. Cookie
            chỉ dùng để giữ phiên đăng nhập và cho bước kích hoạt tài khoản.
          </p>
        </Section>

        <Section title="Ai được xem">
          <ul className="list-disc space-y-2 pl-5 marker:text-slate-400">
            <li>
              Giảng viên phụ trách lớp và giảng viên được mời vào chủ đề xem được thông tin và bài nộp
              của sinh viên liên quan.
            </li>
            <li>Quản trị viên xem được thông tin tài khoản để hỗ trợ và xử lý sự cố.</li>
            <li>
              Sinh viên trong lớp có thể thấy bài nộp và phần thuyết trình của các nhóm khác trong buổi
              thuyết trình và khi đánh giá chéo.
            </li>
          </ul>
        </Section>

        <Section title="Dịch vụ bên thứ ba">
          <p>
            Ứng dụng dùng các dịch vụ sau để vận hành: Vercel (máy chủ ứng dụng), MongoDB Atlas (cơ sở
            dữ liệu), Cloudinary (hình ảnh bài nộp), Ably (cập nhật trực tiếp trong buổi thuyết trình),
            Resend (gửi email) và Google (đăng nhập).
          </p>
        </Section>

        <Section title="Lưu giữ và xoá dữ liệu">
          <p>
            Dữ liệu được giữ trong thời gian ứng dụng còn phục vụ lớp học. Trong trang hồ sơ, bạn có thể
            tự liên kết tài khoản Google khác và gỡ tài khoản cũ. Để sửa thông tin hoặc xoá tài khoản
            cùng dữ liệu, hãy liên hệ giảng viên phụ trách lớp hoặc quản trị viên.
          </p>
        </Section>

        <Section title="Liên hệ">
          <p>
            Mọi câu hỏi về quyền riêng tư, vui lòng liên hệ giảng viên phụ trách lớp hoặc quản trị viên
            của PresentX.
          </p>
        </Section>
      </article>
    </div>
  );
}
