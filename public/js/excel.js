'use strict';

let taiThuVienExcel = null;
async function thuVienExcel() {
  if (window.ExcelJS?.Workbook) return window.ExcelJS;
  if (!taiThuVienExcel) {
    taiThuVienExcel = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('../vendor/exceljs.min.js', import.meta.url).href;
      script.onload = () => window.ExcelJS?.Workbook
        ? resolve(window.ExcelJS)
        : reject(new Error('Thư viện Excel không khởi tạo được.'));
      script.onerror = () => reject(new Error('Không tải được thư viện Excel.'));
      document.head.appendChild(script);
    });
  }
  try {
    return await taiThuVienExcel;
  } catch (error) {
    taiThuVienExcel = null;
    throw error;
  }
}

function tenTepHopLe(tenTep) {
  return String(tenTep || 'du-lieu').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'du-lieu';
}

/** Xuất workbook .xlsx với hàng tiêu đề và định dạng cơ bản. */
export async function xuatExcel({ tenTep, tenSheet = 'Du lieu', cot, dong }) {
  const ExcelJS = await thuVienExcel();
  const sach = new ExcelJS.Workbook();
  sach.creator = 'Coffee CRM';
  sach.created = new Date();
  const sheet = sach.addWorksheet(String(tenSheet).slice(0, 31) || 'Du lieu', {
    views: [{ state: 'frozen', ySplit: 1 }],
    autoFilter: { from: 'A1', to: `${String.fromCharCode(64 + Math.max(1, cot.length))}1` },
  });
  sheet.addRow(cot);
  for (const hang of dong) sheet.addRow(hang.map((giaTri) => giaTri ?? ''));
  sheet.getRow(1).font = { bold: true, color: { argb: 'FF402719' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4EBDD' } };
  sheet.getRow(1).alignment = { vertical: 'middle', wrapText: true };
  sheet.getRow(1).height = 24;
  for (let i = 1; i <= cot.length; i += 1) {
    const header = String(cot[i - 1] ?? '');
    const values = sheet.getColumn(i).values ?? [];
    const max = values.reduce((m, value) => Math.max(m, String(value ?? '').length), header.length);
    sheet.getColumn(i).width = Math.min(42, Math.max(12, max + 2));
  }
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) row.alignment = { vertical: 'top', wrapText: true };
  });
  const buffer = await sach.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const tenHopLe = tenTepHopLe(tenTep);
  a.download = /\.xlsx$/i.test(tenHopLe) ? tenHopLe : `${tenHopLe}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function chuanHoaTieuDe(value) {
  return String(value ?? '')
    .trim()
    .toLocaleLowerCase('vi')
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function giaTriO(cell) {
  const value = cell?.value;
  if (value && typeof value === 'object') {
    if ('formula' in value || 'sharedFormula' in value) throw new Error('Không nhận ô công thức trong tệp nhập.');
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if ('text' in value) return value.text;
    if ('result' in value) return value.result;
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value ?? '';
}

/** Đọc sheet đầu tiên; đối chiếu cột theo tiêu đề, giới hạn kích thước và số dòng. */
export async function docExcel(file, cot, { gioiHanDong = 1000, gioiHanByte = 5 * 1024 * 1024 } = {}) {
  if (!file || !/\.xlsx$/i.test(file.name)) throw new Error('Hãy chọn tệp Excel .xlsx.');
  if (file.size > gioiHanByte) throw new Error('Tệp Excel vượt quá giới hạn 5 MB.');
  const ExcelJS = await thuVienExcel();
  const sach = new ExcelJS.Workbook();
  await sach.xlsx.load(await file.arrayBuffer());
  const sheet = sach.worksheets[0];
  if (!sheet || sheet.rowCount < 1) throw new Error('Tệp Excel không có bảng dữ liệu.');
  if (sheet.actualRowCount - 1 > gioiHanDong) throw new Error(`Tệp có quá ${gioiHanDong} dòng dữ liệu.`);

  const tieuDe = new Map();
  sheet.getRow(1).eachCell((cell, index) => tieuDe.set(chuanHoaTieuDe(giaTriO(cell)), index));
  const viTri = cot.map((muc) => {
    const aliases = [muc.tieuDe, muc.khoa].map(chuanHoaTieuDe);
    const index = aliases.map((key) => tieuDe.get(key)).find(Boolean);
    if (!index && muc.batBuoc !== false) throw new Error(`Thiếu cột “${muc.tieuDe}” trong tệp Excel.`);
    return index ?? null;
  });

  const dong = [];
  const loi = [];
  for (let rowNumber = 2; rowNumber <= sheet.actualRowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const item = {};
    cot.forEach((muc, index) => {
      item[muc.khoa] = viTri[index] ? giaTriO(row.getCell(viTri[index])) : '';
    });
    if (Object.values(item).every((value) => value === '' || value === null)) continue;
    for (const muc of cot) {
      if (muc.batBuoc !== false && String(item[muc.khoa] ?? '').trim() === '') {
        loi.push(`Dòng ${rowNumber}: thiếu ${muc.tieuDe}.`);
      }
      if (typeof muc.chuyen === 'function') item[muc.khoa] = muc.chuyen(item[muc.khoa]);
    }
    dong.push({ dong: rowNumber, duLieu: item });
  }
  if (loi.length) throw new Error(loi.slice(0, 8).join('\n') + (loi.length > 8 ? `\n… và ${loi.length - 8} lỗi khác.` : ''));
  if (!dong.length) throw new Error('Tệp không có dòng dữ liệu để nhập.');
  return dong;
}
