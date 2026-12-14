import ExcelJS from 'exceljs';
import { connectToDB } from '@/lib/db';
import { exhibitionResults, exhibitionMaterial, gradingSettings, reviewScore } from '@/lib/exhibitions';
import { galleryMaterialInfo } from '@/lib/gallery';
import { scoreKeys, surveyMaxScore } from '@/lib/rubricScoring';
import { fail, resultsData, teacherTopic, topicExhibition } from '@/lib/exhibitionServer';

// A session's score sheet as an Excel file (src/lib/exhibitions.js), worked out as the live
// session's: each review out of 10 (total / form's highest total × 10, 2 decimals), each group's
// average per form, and the weighted final score. The sheets keep their formulas, with the values
// already filled in, so a score corrected in a detail sheet carries through to the summary.
// Groups are matched by their number in the first column, not by name: two groups may share a name.
// Only the forms the session uses have a sheet and columns, as in the results dialog; a session
// only for looking gets the list of groups. Who may download it: as for the results.

export const dynamic = 'force-dynamic';

const SHEETS = { summary: 'Tổng hợp', survey: 'Chấm chung', special: 'Đánh giá riêng', about: 'Cách tính' };
const USER_TYPES = { student: 'Sinh viên', teacher: 'Giảng viên', guest: 'Khách' };

function col(n) {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

const ref = (sheet) => `'${sheet}'`;
const dateText = (d) => (d ? new Date(d).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '');
const asciiName = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'phien';

/** The columns one form stores answers under, with a header each: a matrix criterion carries its matrix's title. */
function formColumns(questions) {
  const columns = [];
  for (const q of questions || []) {
    if (!q || q.type === 'section') continue;
    if (q.type === 'matrix') {
      for (const r of q.rows || []) columns.push({ key: r?.text ?? '', header: q.question ? `${q.question}: ${r?.text ?? ''}` : r?.text ?? '', text: false });
    } else {
      columns.push({ key: q.question ?? '', header: q.question ?? '', text: q.type === 'text' });
    }
  }
  return columns;
}

export async function GET(_request, { params }) {
  try {
    await connectToDB();
    const { topic, error } = await teacherTopic(params, { select: 'title resourceRequirements submissionConfig.labels' });
    if (error) return error;
    const { exId } = await params;
    const found = await topicExhibition(topic, exId);
    if (found.error) return found.error;
    const { exhibition } = found;

    const { projects, reviews } = await resultsData(topic, exhibition);
    const results = exhibitionResults(exhibition.grading, projects, reviews);
    const g = gradingSettings(exhibition.grading);
    const formQs = { survey: g.surveyQuestions, special: g.specialEvaluationConfig.surveyQuestions };
    const forms = Object.fromEntries(['survey', 'special'].map((f) => [f, {
      keys: new Set(scoreKeys(formQs[f])),
      max: surveyMaxScore(formQs[f]),
      columns: formColumns(formQs[f]),
    }]));
    const withSurvey = results.forms.survey.inUse;
    const withSpecial = results.forms.special.inUse;
    const scoring = withSurvey || withSpecial;
    const sw = results.forms.survey.weight;
    const pw = results.forms.special.weight;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'PresentX';
    workbook.created = new Date();
    // Excel works every formula out again on opening; the values filled in below are for viewers that do not.
    workbook.calcProperties.fullCalcOnLoad = true;
    const formula = (f, result) => (typeof result === 'number' ? { formula: f, result } : { formula: f });

    // Summary first, so the file opens on it; its formulas read the detail sheets below.
    const summary = workbook.addWorksheet(SHEETS.summary, { views: [{ state: 'frozen', ySplit: 1 }] });
    const place = new Map(results.rows.map((row, i) => [row.id, i + 1])); // a group's number in column A

    const detail = (form) => {
      const sheet = workbook.addWorksheet(SHEETS[form], { views: [{ state: 'frozen', ySplit: 1 }] });
      const { columns, max, keys } = forms[form];
      const first = 7; // first answer column
      const totalCol = first + columns.length;
      sheet.columns = [
        { header: 'STT', key: 'n', width: 6 },
        { header: 'Nhóm', key: 'group', width: 8 },
        { header: 'Dự án', key: 'project', width: 28 },
        { header: 'Người chấm', key: 'name', width: 22 },
        { header: 'Email', key: 'email', width: 26 },
        { header: 'Vai trò', key: 'type', width: 11 },
        ...columns.map((c, i) => ({ header: c.header || `Mục ${i + 1}`, key: `q${i}`, width: c.text ? 30 : 14 })),
        { header: 'Tổng', key: 'total', width: 9 },
        { header: 'Tối đa', key: 'max', width: 9 },
        { header: 'Điểm (/10)', key: 'score10', width: 11 },
        { header: 'Cập nhật', key: 'at', width: 20 },
        // A paper sheet the topic's teacher entered for the grader named on it (src/lib/paperProxy.js).
        { header: 'Nhập thay bởi', key: 'by', width: 22 },
      ];
      sheet.getRow(1).font = { bold: true };
      sheet.getRow(1).alignment = { vertical: 'middle', wrapText: true };
      const projectById = new Map(projects.map((p) => [String(p._id), p]));
      const index = new Map(columns.map((c, i) => [c.key, i]));
      for (const review of reviews) {
        if ((review.form === 'special' ? 'special' : 'survey') !== form) continue;
        const project = projectById.get(String(review.projectId));
        if (!project) continue; // the group was removed
        const values = {};
        for (const s of review.scores || []) {
          const i = index.get(s?.label ?? '');
          if (i === undefined || !keys.has(s.label)) continue;
          values[`q${i}`] = columns[i].text ? (s.textValue || '') : (typeof s.score === 'number' ? s.score : null);
        }
        const { total, score10 } = reviewScore(review, forms[form]);
        const row = sheet.addRow({
          n: place.get(String(review.projectId)),
          group: Number.isFinite(project.groupNumber) ? project.groupNumber : '',
          project: project.projectName || '',
          name: review.reviewerName || 'Không tên',
          email: review.reviewerEmail || '',
          type: USER_TYPES[review.userType] || '',
          ...values,
          max,
          at: dateText(review.updatedAt || review.createdAt),
          by: review.enteredBy ? (review.enteredBy.name || review.enteredBy.email || '') : '',
        });
        const r = row.number;
        const total$ = `${col(totalCol)}${r}`;
        const max$ = `${col(totalCol + 1)}${r}`;
        row.getCell(totalCol).value = columns.length
          ? formula(`SUM(${col(first)}${r}:${col(totalCol - 1)}${r})`, total)
          : 0;
        row.getCell(totalCol + 2).value = formula(`IF(${max$}=0,"",ROUND(${total$}/${max$}*10,2))`, score10);
        row.getCell(totalCol + 2).numFmt = '0.00';
      }
      return { sheet, scoreCol: col(totalCol + 2) };
    };

    const surveySheet = withSurvey ? detail('survey') : null;
    const specialSheet = withSpecial ? detail('special') : null;

    summary.columns = [
      { header: 'STT', key: 'n', width: 6 },
      { header: 'Nhóm', key: 'group', width: 8 },
      { header: 'Dự án', key: 'project', width: 30 },
      { header: 'Tên nhóm', key: 'groupName', width: 20 },
      ...(withSurvey ? [
        { header: 'Lượt chấm chung', key: 'sCount', width: 12 },
        { header: 'Điểm TB chấm chung (/10)', key: 'sAvg', width: 15 },
      ] : []),
      ...(withSpecial ? [
        { header: 'Lượt đánh giá riêng', key: 'pCount', width: 12 },
        { header: 'Điểm TB đánh giá riêng (/10)', key: 'pAvg', width: 15 },
      ] : []),
      ...(scoring ? [{ header: 'Điểm cuối (/10)', key: 'final', width: 12 }] : []),
    ];
    summary.getRow(1).font = { bold: true };
    summary.getRow(1).alignment = { vertical: 'middle', wrapText: true };
    const countOf = (sheetName, scoreCol, r) => `COUNTIFS(${ref(sheetName)}!$A:$A,A${r},${ref(sheetName)}!$${scoreCol}:$${scoreCol},">=0")`;
    const avgOf = (sheetName, scoreCol, r) => `IFERROR(AVERAGEIFS(${ref(sheetName)}!$${scoreCol}:$${scoreCol},${ref(sheetName)}!$A:$A,A${r},${ref(sheetName)}!$${scoreCol}:$${scoreCol},">=0"),"")`;
    const cell = (key, r) => `${summary.getColumn(key).letter}${r}`; // the summary's columns move with the forms shown
    results.rows.forEach((row, i) => {
      const r = i + 2;
      const cells = {
        n: i + 1,
        group: row.groupNumber ?? '',
        project: row.projectName,
        groupName: row.groupName,
      };
      if (withSurvey) {
        cells.sCount = formula(countOf(SHEETS.survey, surveySheet.scoreCol, r), row.survey.count);
        cells.sAvg = formula(avgOf(SHEETS.survey, surveySheet.scoreCol, r), row.survey.avg);
      }
      if (withSpecial) {
        cells.pCount = formula(countOf(SHEETS.special, specialSheet.scoreCol, r), row.special.count);
        cells.pAvg = formula(avgOf(SHEETS.special, specialSheet.scoreCol, r), row.special.avg);
      }
      if (withSurvey && withSpecial) {
        const [sCount, sAvg, pCount, pAvg] = ['sCount', 'sAvg', 'pCount', 'pAvg'].map((key) => cell(key, r));
        const both = sw + pw > 0 ? `(${sAvg}*${sw}+${pAvg}*${pw})/(${sw}+${pw})` : `(${sAvg}+${pAvg})/2`;
        cells.final = formula(`IF(AND(${sCount}=0,${pCount}=0),"",IF(${pCount}=0,ROUND(${sAvg},2),IF(${sCount}=0,ROUND(${pAvg},2),ROUND(${both},2))))`, row.final);
      } else if (scoring) {
        const [count, avg] = withSurvey ? ['sCount', 'sAvg'] : ['pCount', 'pAvg'];
        cells.final = formula(`IF(${cell(count, r)}=0,"",ROUND(${cell(avg, r)},2))`, row.final);
      }
      const added = summary.addRow(cells);
      for (const key of ['sAvg', 'pAvg', 'final']) {
        if (key in cells) added.getCell(key).numFmt = '0.00';
      }
    });

    // How the numbers are worked out, and the session's settings when the file was made.
    const about = workbook.addWorksheet(SHEETS.about);
    about.columns = [{ key: 'k', width: 28 }, { key: 'v', width: 90 }];
    const material = galleryMaterialInfo(topic, exhibitionMaterial(exhibition));
    const windowText = exhibition.startAt || exhibition.endAt
      ? `${exhibition.startAt ? dateText(exhibition.startAt) : 'không giới hạn'} → ${exhibition.endAt ? dateText(exhibition.endAt) : 'không giới hạn'}`
      : 'Không giới hạn';
    const lines = [
      ['Phiên triển lãm', exhibition.name],
      ['Chủ đề', topic.title || ''],
      ['Tài liệu trưng bày', material.label],
      ...(scoring ? [['Thời gian chấm', windowText]] : [['Chấm điểm', 'Không: phiên này chỉ để xem.']]),
      ...(withSurvey ? [
        ['Bảng chấm chung', `${forms.survey.keys.size} mục chấm, tối đa ${forms.survey.max} điểm, trọng số ${sw}`],
      ] : []),
      ...(withSpecial ? [
        ['Bảng đánh giá riêng', `${forms.special.keys.size} mục chấm, tối đa ${forms.special.max} điểm, trọng số ${pw}`],
        ['Người đánh giá riêng', g.specialEvaluationConfig.evaluatorEmails.join(', ') || '(chưa có)'],
      ] : []),
      ...(scoring ? [
        ['Điểm một lượt chấm', 'Tổng điểm các mục ÷ điểm tối đa của bảng × 10, làm tròn 2 chữ số.'],
        ['Điểm của nhóm', 'Trung bình các lượt chấm của nhóm, tính riêng cho từng bảng.'],
        ['Điểm cuối', withSurvey && withSpecial
          ? `Khi nhóm có cả hai loại điểm: (chấm chung × ${sw} + đánh giá riêng × ${pw}) ÷ ${sw + pw || 2}${sw + pw ? '' : ' (hai trọng số đều bằng 0 nên tính trung bình)'}. Khi chỉ có một loại: lấy loại đó.`
          : `Bằng điểm trung bình ${withSurvey ? 'chấm chung' : 'đánh giá riêng'}.`],
      ] : []),
      ['Xuất lúc', dateText(new Date())],
    ];
    for (const [k, v] of lines) about.addRow({ k, v });
    about.getColumn('k').font = { bold: true };
    about.getColumn('v').alignment = { wrapText: true, vertical: 'top' };

    const buffer = await workbook.xlsx.writeBuffer();
    const fileName = `Ket-qua_${asciiName(exhibition.name)}.xlsx`;
    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(`Kết quả - ${exhibition.name}.xlsx`)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Exhibition export error:', err);
    return fail(500, 'Lỗi máy chủ. Vui lòng thử lại.');
  }
}
