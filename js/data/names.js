// Thay tên bác sĩ bằng mã trước khi gửi cho AI, rồi đổi ngược lại.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function pseudonymize(text, names) {
  const codes = new Map();
  let out = String(text).normalize('NFC');
  [...names].sort((a, b) => b.length - a.length).forEach((name, i) => {
    const code = `BS${String(i + 1).padStart(2, '0')}`;
    const bare = esc(name.normalize('NFC'));
    // Sau "BS" thì không phân biệt hoa thường; đứng một mình thì phải viết hoa đúng tên.
    const withTitle = new RegExp(`(?<![\\p{L}])(?:bs|bác sĩ|bác sỹ)\\.?\\s*${bare}(?![\\p{L}])`, 'giu');
    const alone = new RegExp(`(?<![\\p{L}])${bare}(?![\\p{L}])`, 'gu');
    const next = out.replace(withTitle, code).replace(alone, code);
    if (next !== out) codes.set(code, name);
    out = next;
  });
  return { text: out, codes };
}
