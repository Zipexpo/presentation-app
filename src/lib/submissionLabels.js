/**
 * A topic stores the labels of its submission fields. The defaults the model and the API fill in
 * are English, so both the teacher's settings and the student's form show those in Vietnamese.
 * Labels a teacher typed are shown as they are. Display only: nothing compares these strings.
 */
export const DEFAULT_LABELS_VI = new Map([
  ['Source Code', 'Mã nguồn'],
  ['Thumbnail', 'Ảnh bìa'],
  ['Additional Materials', 'Tài liệu bổ sung'],
  ['Group Name', 'Nhóm'],
  ['Demo Video', 'Video demo'],
  ['Presentation Slides', 'Slide thuyết trình'],
]);

/** The label to show: the Vietnamese default for an untouched English one, else as typed. */
export const showLabel = (label, fallback) => (label ? DEFAULT_LABELS_VI.get(label) ?? label : fallback);
