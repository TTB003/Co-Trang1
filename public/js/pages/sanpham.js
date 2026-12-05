/**
 * Trang NHÓM 2 — Quản lý sản phẩm (CN2.1 → CN2.7).
 * Xem dạng thẻ hoặc dạng bảng, cảnh báo tồn kho và áp dụng khuyến mãi.
 */
'use strict';

import { api } from '../api.js';
import { docExcel, xuatExcel } from '../excel.js';
import { anhSanPham } from '../hinh-san-pham.js';
import { coQuyen, danhSach } from '../store.js';
import { ngay, so, tien } from '../format.js';
import {
  bang,
  bangPhu,
  baoLoiApi,
  canhBao,
  dangXuLy,
  docBieuMau,
  el,
  hopThoai,
  icon,
  luoiTruong,
  moTaCot,
  nhan,
  nut,
  oTrong,
  phanTrang,
  thanhCong,
  the,
  theSoLieu,
  truong,
  xacNhan,
  xoaHet,
} from '../ui.js';

/** Dữ liệu nạp trước cho biểu mẫu sản phẩm. */
const DU_LIEU = { loaiSanPham: [] };

/** Thu nhỏ ảnh trước khi gửi để payload và dữ liệu lưu trong PostgreSQL gọn. */
async function nenAnhSanPham(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.');
  }
  if (file.size > 12 * 1024 * 1024) throw new Error('Ảnh gốc không được lớn hơn 12 MB.');

  const anh = await createImageBitmap(file);
  if (anh.width * anh.height > 40_000_000) {
    anh.close();
    throw new Error('Kích thước ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.');
  }

  let chieuRong = Math.min(720, anh.width);
  let chieuCao = Math.max(1, Math.round((anh.height * chieuRong) / anh.width));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  let dataUrl = '';
  while (true) {
    canvas.width = chieuRong;
    canvas.height = chieuCao;
    context.fillStyle = '#f5eee4';
    context.fillRect(0, 0, chieuRong, chieuCao);
    context.drawImage(anh, 0, 0, chieuRong, chieuCao);
    for (const chatLuong of [0.82, 0.72, 0.62, 0.52]) {
      dataUrl = canvas.toDataURL('image/jpeg', chatLuong);
      if (dataUrl.length <= 180_000) break;
    }
    if (dataUrl.length <= 180_000 || chieuRong <= 320) break;
    chieuRong = Math.max(320, Math.round(chieuRong * 0.8));
    chieuCao = Math.max(1, Math.round((anh.height * chieuRong) / anh.width));
  }
  anh.close();
  if (dataUrl.length > 180_000) throw new Error('Không thể nén ảnh đủ nhỏ. Hãy chọn ảnh khác.');
  return dataUrl;
}

/** Nạp danh sách loại sản phẩm cho ô chọn. */
async function napLoaiSanPham() {
  const ketQua = await api.doc('/api/loaisanpham', { pageSize: 100 });
  DU_LIEU.loaiSanPham = Array.isArray(ketQua?.items) ? ketQua.items : [];
}

/** Nhãn trạng thái tồn kho của một sản phẩm. */
function nhanTonKho(ban) {
  if (Number(ban.soLuong) <= 0) return nhan('Hết hàng', 'nhan-do');
  if (ban.sapHetHang) return nhan(`Sắp hết (${so(ban.soLuong)})`, 'nhan-vang');
  return nhan(`Còn ${so(ban.soLuong)}`, 'nhan-xanh');
}

/** Màn hình quản lý sản phẩm. */
export const manHinh = {
  ma: 'sanpham',
  tieuDe: 'Sản phẩm',
  moTa: 'Danh mục đồ uống kèm giá bán, tồn kho và khuyến mãi đang áp dụng.',
  bieuTuong: 'san-pham',
  quyen: 'catalog.view',

  async hienThi(container, ctx) {
    const coQuyenQuanLy = coQuyen('catalog.manage');
    await napLoaiSanPham();

    const trangThai = {
      page: Number(ctx.query.page) || 1,
      pageSize: Number(ctx.query.pageSize) || 12,
      q: ctx.query.q ?? '',
      maLoai: ctx.query.maLoai ?? '',
      trangThai: ctx.query.trangThai ?? '',
      chiKhuyenMai: ctx.query.chiKhuyenMai === 'true',
      sapHet: ctx.query.sapHet === 'true',
      conHang: ctx.query.conHang !== 'false',
      sortBy: ctx.query.sortBy ?? 'tenSP',
      sortDir: ctx.query.sortDir ?? 'asc',
      kieuXem: ctx.query.kieuXem ?? 'the',
    };

    const thanhCongCu = el('div', { lop: 'thanh-cong-cu' });
    const inputExcelSanPham = document.createElement('input');
    inputExcelSanPham.type = 'file';
    inputExcelSanPham.accept = '.xlsx';
    inputExcelSanPham.hidden = true;
    inputExcelSanPham.style.display = 'none';
    inputExcelSanPham.addEventListener('change', async () => {
      const file = inputExcelSanPham.files?.[0];
      inputExcelSanPham.value = '';
      if (!file) return;
      try {
        const cacDong = await docExcel(file, [
          { khoa: 'maLoai', tieuDe: 'Mã loại', chuyen: (value) => Number(value) },
          { khoa: 'tenSP', tieuDe: 'Tên sản phẩm' },
          { khoa: 'moTa', tieuDe: 'Mô tả', batBuoc: false },
          { khoa: 'gia', tieuDe: 'Giá bán', chuyen: (value) => Number(value) },
        ]);
        if (cacDong.some(({ duLieu }) => !Number.isInteger(duLieu.maLoai) || duLieu.maLoai < 1 || !Number.isFinite(duLieu.gia) || duLieu.gia < 0)) {
          throw new Error('Mã loại phải là số nguyên dương, giá bán phải là số không âm.');
        }
        const dongY = await xacNhan({
          tieuDe: 'Xác nhận nhập sản phẩm',
          noiDung: `Tệp có ${cacDong.length} dòng hợp lệ. Sản phẩm mới sẽ bắt đầu với tồn kho 0; hãy lập phiếu nhập để ghi nhận hàng và giá vốn. Tiếp tục?`,
          nhanDongY: `Nhập ${cacDong.length} sản phẩm`,
        });
        if (!dongY) return;
        const loiDong = [];
        let soThanhCong = 0;
        for (const muc of cacDong) {
          try {
            await api.post('/api/sanpham', { ...muc.duLieu, soLuong: 0, trangThai: 'Đang bán' });
            soThanhCong += 1;
          } catch (loi) {
            loiDong.push(`Dòng ${muc.dong}: ${loi.message}`);
          }
        }
        await veNoiDung();
        thanhCong('Đã xử lý nhập Excel', `${soThanhCong} thành công, ${loiDong.length} lỗi.`);
        if (loiDong.length) canhBao('Một số dòng chưa nhập được', loiDong.slice(0, 5).join('\n'));
      } catch (loi) {
        baoLoiApi(loi, 'Không đọc được tệp Excel');
      }
    });
    const vungNoiDung = el('div', {});
    const vungThongKe = el('div', { lop: 'luoi-thong-ke', thuocTinh: { style: 'margin-bottom:16px' } });

    /** Gọi API danh sách sản phẩm theo trạng thái hiện tại. */
    async function taiDuLieu() {
      const ketQua = await api.doc('/api/sanpham', {
        page: trangThai.page,
        pageSize: trangThai.pageSize,
        q: trangThai.q,
        maLoai: trangThai.maLoai,
        trangThai: trangThai.trangThai,
        chiKhuyenMai: trangThai.chiKhuyenMai ? 'true' : '',
        sapHet: trangThai.sapHet ? 'true' : '',
        conHang: trangThai.conHang ? 'true' : '',
        sortBy: trangThai.sortBy,
        sortDir: trangThai.sortDir,
      });
      return {
        items: Array.isArray(ketQua?.items) ? ketQua.items : [],
        phan: ketQua?.pagination ?? { page: 1, pageSize: trangThai.pageSize, total: 0, totalPages: 1 },
      };
    }

    /** Vẽ các thẻ số liệu tồn kho. */
    async function veThongKe() {
      xoaHet(vungThongKe);
      try {
        const canhBaoTon = await api.doc('/api/sanpham/canh-bao-ton');
        const haoHut = await api.doc('/api/baocao/hao-hut').catch(() => ({ tongTien: 0 }));
        const hetHang = (canhBaoTon.items ?? []).filter((sp) => Number(sp.soLuong) === 0).length;
        const theHaoHut = theSoLieu({
          nhan: 'Tổng tiền hàng hao hụt',
          giaTri: tien(haoHut.tongTien ?? 0),
          sac: 'sac-chili',
          bieuTuong: 'canh-bao',
        });
        theHaoHut.append(nut({
          nhan: 'Chi tiết',
          lop: 'nut-trong nut-nho',
          nghe: () => moChiTietHaoHut(),
        }));
        vungThongKe.append(
          theSoLieu({
            nhan: 'Ngưỡng cảnh báo',
            giaTri: so(canhBaoTon.nguong),
            phu: 'Số lượng tồn tối thiểu nên duy trì',
            bieuTuong: 'kho',
          }),
          theSoLieu({
            nhan: 'Sản phẩm sắp hết',
            giaTri: so((canhBaoTon.items ?? []).length - hetHang),
            sac: 'sac-honey',
            bieuTuong: 'canh-bao',
          }),
          theSoLieu({
            nhan: 'Sản phẩm đã hết',
            giaTri: so(hetHang),
            sac: 'sac-chili',
            bieuTuong: 'canh-bao',
          }),
          theHaoHut
        );
      } catch {
        // Bỏ qua nếu chưa tải được cảnh báo tồn kho.
      }
    }

    /** Xem các lần giảm tồn kho, có thể lọc theo khoảng ngày. */
    async function moChiTietHaoHut() {
      const phamVi = el('select', {});
      for (const [value, label] of [['tat-ca', 'Tổng'], ['nam', 'Theo năm'], ['khoang-ngay', 'Lọc từ ngày đến ngày']]) {
        phamVi.append(el('option', { vanBan: label, thuocTinh: { value } }));
      }
      const nam = el('select', {});
      const namHienTai = new Date().getFullYear();
      for (let giaTri = namHienTai; giaTri >= namHienTai - 9; giaTri -= 1) {
        nam.append(el('option', { vanBan: String(giaTri), thuocTinh: { value: String(giaTri) } }));
      }
      const quy = el('select', {});
      quy.append(el('option', { vanBan: 'Tất cả quý', thuocTinh: { value: '' } }));
      for (let giaTri = 1; giaTri <= 4; giaTri += 1) quy.append(el('option', { vanBan: `Quý ${giaTri}`, thuocTinh: { value: String(giaTri) } }));
      const thang = el('select', {});
      const nhanNam = el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Năm' }), nam]);
      const nhanQuy = el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Quý' }), quy]);
      const nhanThang = el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Tháng' }), thang]);
      const tuNgay = el('input', { kieu: 'date' });
      const denNgay = el('input', { kieu: 'date' });
      const nhanTuNgay = el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Từ ngày' }), tuNgay]);
      const nhanDenNgay = el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Đến ngày' }), denNgay]);
      const tong = el('strong', { vanBan: 'Tổng tiền hao hụt: …' });
      const vungBang = el('div', {});
      const capNhatThang = () => {
        xoaHet(thang);
        thang.append(el('option', { vanBan: quy.value ? 'Tất cả tháng' : 'Chọn tháng', thuocTinh: { value: '' } }));
        const dau = quy.value ? (Number(quy.value) - 1) * 3 + 1 : 1;
        const cuoi = quy.value ? Number(quy.value) * 3 : 12;
        for (let giaTri = dau; giaTri <= cuoi; giaTri += 1) thang.append(el('option', { vanBan: `Tháng ${giaTri}`, thuocTinh: { value: String(giaTri) } }));
      };
      const capNhatBoLoc = () => {
        const theoNam = phamVi.value === 'nam';
        const theoNgay = phamVi.value === 'khoang-ngay';
        nhanNam.hidden = !theoNam;
        nhanQuy.hidden = !theoNam;
        nhanThang.hidden = !theoNam || !quy.value;
        nhanTuNgay.hidden = !theoNgay;
        nhanDenNgay.hidden = !theoNgay;
      };
      capNhatThang();
      const noiDung = el('div', {}, [
        el('div', { lop: 'thanh-cong-cu' }, [
          el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Thời gian' }), phamVi]),
          nhanNam, nhanQuy, nhanThang, nhanTuNgay, nhanDenNgay,
          nut({ nhan: 'Xóa lọc', lop: 'nut-trong nut-nho', nghe: () => { phamVi.value = 'tat-ca'; quy.value = ''; thang.value = ''; tuNgay.value = ''; denNgay.value = ''; capNhatThang(); capNhatBoLoc(); taiChiTiet(); } }),
        ]),
        el('p', { thuocTinh: { style: 'margin:0 0 12px' } }, [tong]),
        vungBang,
      ]);
      const hop = hopThoai({ tieuDe: 'Chi tiết hàng hao hụt', than: noiDung, rong: true });

      async function taiChiTiet() {
        try {
          const theoNam = phamVi.value === 'nam';
          const theoNgay = phamVi.value === 'khoang-ngay';
          const ketQua = await api.doc('/api/baocao/hao-hut', {
            ...(theoNam ? { nam: nam.value, ...(quy.value ? { quy: quy.value } : {}), ...(quy.value && thang.value ? { thang: thang.value } : {}) } : {}),
            ...(theoNgay ? { ...(tuNgay.value ? { tuNgay: tuNgay.value } : {}), ...(denNgay.value ? { denNgay: denNgay.value } : {}) } : {}),
          });
          tong.textContent = `Tổng tiền hao hụt: ${tien(ketQua.tongTien ?? 0)} · ${so(ketQua.soLan ?? 0)} lần điều chỉnh`;
          xoaHet(vungBang);
          vungBang.append(ketQua.items?.length ? bangPhu({
            cot: [
              { tieuDe: 'Ngày', lop: 'so', lay: (dong) => new Date(dong.ngayTao).toLocaleString('vi-VN') },
              { tieuDe: 'Sản phẩm', truong: 'tenSP' },
              { tieuDe: 'Số lượng giảm', lop: 'so', lay: (dong) => so(dong.soLuongGiam) },
              { tieuDe: 'Tiền hao hụt', lop: 'so', lay: (dong) => tien(dong.tienTonThat) },
              { tieuDe: 'Lý do', truong: 'lyDo' },
              { tieuDe: 'Người điều chỉnh', truong: 'tenDangNhap' },
            ],
            duLieu: ketQua.items,
          }) : oTrong({ tieuDe: 'Chưa có lần giảm tồn kho trong thời gian này', bieuTuong: 'kho' }));
        } catch (loi) {
          baoLoiApi(loi, 'Không tải được chi tiết hàng hao hụt');
        }
      }
      phamVi.addEventListener('change', () => { capNhatBoLoc(); taiChiTiet(); });
      quy.addEventListener('change', () => { thang.value = ''; capNhatThang(); capNhatBoLoc(); taiChiTiet(); });
      nam.addEventListener('change', taiChiTiet);
      thang.addEventListener('change', taiChiTiet);
      tuNgay.addEventListener('change', taiChiTiet);
      denNgay.addEventListener('change', taiChiTiet);
      capNhatBoLoc();
      await taiChiTiet();
      return hop;
    }

    /** Thẻ sản phẩm cho chế độ xem dạng lưới. */
    function theSanPham(ban) {
      const chanThe = el('div', { lop: 'chan-the' }, [
        el('span', { lop: 'ton', vanBan: `Tồn: ${so(ban.soLuong)}` }),
        el('div', { lop: 'gon' }, [
          ban.coKhuyenMai ? nhan('Giảm giá', 'nhan-cam') : null,
          nhan(ban.trangThai),
        ]),
      ]);

      const gium = el('div', { lop: 'than' }, [
        el('div', { lop: 'thong-tin-san-pham' }, [
          el('div', { lop: 'ten-va-loai-san-pham' }, [
            el('h3', { vanBan: ban.tenSP }),
            el('div', { lop: 'danh-muc', vanBan: ban.tenLoai }),
          ]),
          el('div', { lop: 'gia' }, [
            el('span', { vanBan: tien(ban.giaSauGiam) }),
            ban.coKhuyenMai
              ? el('span', { lop: 'gia-goc', vanBan: tien(ban.gia) })
              : null,
          ]),
        ]),
        chanThe,
        el('div', { lop: 'nhom-nut', thuocTinh: { style: 'margin-top:10px' } }, [
          nut({
            nhan: 'Chi tiết',
            bieuTuong: 'ho-so',
            nho: true,
            nghe: () => moChiTiet(ban),
          }),
          ...(coQuyenQuanLy
            ? [
                nut({ nhan: 'Sửa', bieuTuong: 'sua', nho: true, nghe: () => moBieuMau('sua', ban) }),
                ...(!Number(ban.coPhatSinhGiaoDich) ? [nut({ nhan: 'Xóa', bieuTuong: 'xoa', nho: true, nguyHiem: true, nghe: () => xoaSanPham(ban) })] : []),
              ]
            : []),
        ]),
      ]);

      return el('div', { lop: 'the-san-pham' }, [
        el('div', { lop: 'anh' }, [anhSanPham(ban)]),
        gium,
      ]);
    }

    /** Vẽ nội dung theo chế độ xem đang chọn. */
    async function veNoiDung() {
      xoaHet(vungNoiDung);
      const { items, phan } = await taiDuLieu();

      if (items.length === 0) {
        vungNoiDung.append(
          oTrong({
            tieuDe: 'Không có sản phẩm nào',
            moTa: 'Thử đổi từ khóa tìm kiếm hoặc bộ lọc loại sản phẩm.',
            bieuTuong: 'san-pham',
          })
        );
        return;
      }

      if (trangThai.kieuXem === 'the') {
        vungNoiDung.append(el('div', { lop: 'uu-tien-hang' }, items.map(theSanPham)));
      } else {
        vungNoiDung.append(
          bang({
            cot: [
              { tieuDe: 'Mã', truong: 'maSP', lop: 'so' },
              { tieuDe: 'Tên sản phẩm', truong: 'tenSP', lop: 'manh', sapXepTheo: 'tenSP' },
              { tieuDe: 'Loại', truong: 'tenLoai', sapXepTheo: 'tenLoai' },
              { tieuDe: 'Giá bán', lop: 'so', sapXepTheo: 'gia', lay: (ban) => tien(ban.gia) },
              {
                tieuDe: 'Giá sau giảm',
                lop: 'so',
                lay: (ban) =>
                  ban.coKhuyenMai ? tien(ban.giaSauGiam) : '—',
              },
              { tieuDe: 'Tồn kho', lop: 'so', sapXepTheo: 'soLuong', dung: (ban) => nhanTonKho(ban) },
              { tieuDe: 'Trạng thái', dung: (ban) => nhan(ban.trangThai) },
              {
                tieuDe: 'Thao tác',
                lop: 'cot-thao-tac',
                dung: (ban) =>
                  el('div', { lop: 'gon', thuocTinh: { style: 'justify-content:flex-end' } }, [
                    nut({
                      nhan: 'Chi tiết',
                      bieuTuong: 'ho-so',
                      nho: true,
                      nghe: () => moChiTiet(ban),
                    }),
                    ...(coQuyenQuanLy
                      ? [nut({ nhan: 'Sửa', bieuTuong: 'sua', nho: true, nghe: () => moBieuMau('sua', ban) }), ...(!Number(ban.coPhatSinhGiaoDich) ? [nut({
                      nhan: 'Xóa',
                      bieuTuong: 'xoa',
                      nho: true,
                      nguyHiem: true,
                      nghe: () => xoaSanPham(ban),
                    })] : [])]
                      : []),
                  ]),
              },
            ],
            duLieu: items,
            sapXep: {
              truong: trangThai.sortBy,
              chieu: trangThai.sortDir,
              khiDoi: (ten) => {
                if (trangThai.sortBy === ten) {
                  trangThai.sortDir = trangThai.sortDir === 'asc' ? 'desc' : 'asc';
                } else {
                  trangThai.sortBy = ten;
                  trangThai.sortDir = 'asc';
                }
                veNoiDung();
              },
            },
          })
        );
      }

      vungNoiDung.append(
        phanTrang({
          phan,
          khiDoiTrang: (trang) => {
            trangThai.page = trang;
            veNoiDung();
          },
          khiDoiCoTrang: (co) => {
            trangThai.pageSize = co;
            trangThai.page = 1;
            veNoiDung();
          },
        })
      );
    }

    /** Hộp thoại thêm / sửa sản phẩm (CN2.1, CN2.2). */
    function moBieuMau(cheDo, ban = null) {
      let hinhAnh = ban?.hinhAnh ?? null;
      const xemTruocAnh = anhSanPham(ban ?? {}, 'anh-san-pham-xem-truoc');
      const oChonAnh = el('input', {
        kieu: 'file',
        thuocTinh: { accept: 'image/jpeg,image/png,image/webp', 'aria-label': 'Chọn ảnh sản phẩm từ máy tính' },
      });
      oChonAnh.addEventListener('change', async () => {
        const file = oChonAnh.files?.[0];
        if (!file) return;
        try {
          hinhAnh = await nenAnhSanPham(file);
          xemTruocAnh.src = hinhAnh;
        } catch (loi) {
          oChonAnh.value = '';
          canhBao('Không dùng được ảnh này', loi.message);
        }
      });
      const bieuMau = el('form', { thuocTinh: { novalidate: true } }, [
        luoiTruong([
          truong({
            ten: 'tenSP',
            nhan: 'Tên sản phẩm',
            loai: 'text',
            batBuoc: true,
            giaTri: ban?.tenSP ?? '',
            thuocTinh: { maxlength: 150 },
          }),
          truong({
            ten: 'maLoai',
            nhan: 'Loại sản phẩm',
            loai: 'select',
            batBuoc: true,
            so: true,
            giaTri: ban?.maLoai ?? '',
            tuyChon: {
              muc: DU_LIEU.loaiSanPham.map((loai) => ({ giaTri: loai.maLoai, nhan: loai.tenLoai })),
              mucRong: '— Chọn loại sản phẩm —',
            },
          }),
          truong({
            ten: 'gia',
            nhan: 'Giá bán (đồng)',
            loai: 'number',
            so: true,
            batBuoc: Boolean(ban),
            giaTri: ban?.gia ?? '',
            thuocTinh: { min: 0, step: 1000 },
          }),
          truong({
            ten: 'soLuong',
            nhan: 'Số lượng tồn kho',
            loai: 'number',
            so: true,
            giaTri: ban?.soLuong ?? 0,
            goiY: ban ? 'Chỉ được giảm tồn kho hiện tại; muốn tăng hàng hãy lập phiếu nhập.' : 'Hàng trong kho được cộng qua phiếu nhập.',
            thuocTinh: { min: 0, step: 1, ...(ban ? { max: ban.soLuong } : { disabled: true }) },
          }),
          truong({
            ten: 'trangThai',
            nhan: 'Trạng thái',
            loai: 'select',
            giaTri: ban?.trangThai ?? 'Hết hàng',
            tuyChon: { muc: danhSach('trangThaiSanPham') },
          }),
          el('div', { lop: 'truong rong' }, [
            el('span', { vanBan: 'Ảnh sản phẩm' }),
            xemTruocAnh,
            oChonAnh,
            el('span', { lop: 'goi-y', vanBan: 'Chọn ảnh từ máy. Ảnh sẽ được thu nhỏ và lưu trong cơ sở dữ liệu.' }),
          ]),
          truong({
            ten: 'moTa',
            nhan: 'Mô tả',
            loai: 'textarea',
            rong: true,
            giaTri: ban?.moTa ?? '',
            thuocTinh: { maxlength: 255 },
          }),
        ]),
      ]);

      const oLyDoGiamTon = cheDo === 'sua'
        ? truong({
            ten: 'lyDoGiamTon',
            nhan: 'Lý do giảm tồn kho (bắt buộc nếu có giảm)',
            loai: 'textarea',
            rong: true,
            goiY: 'Ví dụ: sản phẩm hư hỏng khi kiểm kê.',
            thuocTinh: { maxlength: 255 },
          })
        : null;
      const oSoLuongTon = bieuMau.querySelector('[name="soLuong"]');
      const truongSoLuongTon = oSoLuongTon?.closest('.truong');
      const truongTrangThai = bieuMau.querySelector('[name="trangThai"]')?.closest('.truong');
      const truongGiaBan = bieuMau.querySelector('[name="gia"]')?.closest('.truong');
      const loiGiaBan = el('small', { lop: 'loi-truong-so', thuocTinh: { role: 'alert', hidden: true } });
      if (ban && Number(ban.giaBanToiThieu) > 0) {
        truongGiaBan?.append(el('small', {
          lop: 'loi-truong-so',
          vanBan: `Giá bán tối thiểu của sản phẩm này là ${tien(ban.giaBanToiThieu)} (giá nhập gần nhất + 10.000đ).`,
        }));
      }
      truongGiaBan?.append(loiGiaBan);
      if (oLyDoGiamTon && truongSoLuongTon) {
        oLyDoGiamTon.hidden = true;
        truongTrangThai?.insertAdjacentElement('afterend', oLyDoGiamTon);
        const capNhatLyDo = () => {
          oLyDoGiamTon.hidden = Number(oSoLuongTon.value) >= Number(ban.soLuong);
        };
        oSoLuongTon.addEventListener('input', capNhatLyDo);
        capNhatLyDo();
      }
      if (cheDo === 'sua') {
        bieuMau.querySelector('.luoi-truong')?.append(
          el('p', {
            lop: 'goi-y rong',
            vanBan: 'Giá bán tối thiểu theo phiếu nhập gần nhất là giá nhập + 10.000đ. Bạn có thể tăng cao hơn; nếu cần đổi mức cộng tối thiểu này, hãy báo quản trị viên để điều chỉnh quy định chung.',
          })
        );
      }

      const nutLuu = nut({
        nhan: cheDo === 'tao' ? 'Thêm sản phẩm' : 'Lưu thay đổi',
        bieuTuong: 'tick',
        chinh: true,
        nghe: () => gui(),
      });

      const hop = hopThoai({
        tieuDe: cheDo === 'tao' ? 'Thêm sản phẩm mới' : `Cập nhật: ${ban?.tenSP ?? ''}`,
        moTa: cheDo === 'tao' ? 'Sản phẩm mới sẽ hiển thị ngay trong danh mục.' : `Mã sản phẩm ${ban?.maSP}`,
        than: bieuMau,
        nutChan: [nut({ nhan: 'Hủy bỏ', lop: 'nut-trong', nghe: () => hop.dong() }), nutLuu],
        rong: true,
      });

      const oGiaBan = bieuMau.querySelector('[name="gia"]');
      oGiaBan.type = 'text';
      oGiaBan.inputMode = 'numeric';
      oGiaBan.value = String(oGiaBan.value ?? '').replace(/\D/g, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      oGiaBan.addEventListener('input', () => {
        const chuSo = oGiaBan.value.replace(/\D/g, '');
        oGiaBan.value = chuSo.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        const giaNhap = Number(String(oGiaBan.value).replace(/\./g, '')) || 0;
        const giaToiThieu = Number(ban?.giaBanToiThieu ?? 0);
        const giaCu = Number(ban?.gia ?? 0);
        const khongHopLe = giaToiThieu > 0 && giaNhap < giaToiThieu && giaNhap !== giaCu;
        loiGiaBan.textContent = khongHopLe ? `Giá bán phải từ ${tien(giaToiThieu)} trở lên.` : '';
        loiGiaBan.hidden = !khongHopLe;
        oGiaBan.setAttribute('aria-invalid', String(khongHopLe));
      });

      /** Gửi dữ liệu sản phẩm lên máy chủ. */
      async function gui() {
        const duLieu = docBieuMau(bieuMau);
        if (!duLieu.tenSP) {
          canhBao('Thiếu thông tin', 'Vui lòng nhập tên sản phẩm.');
          return;
        }
        if (!duLieu.maLoai) {
          canhBao('Thiếu thông tin', 'Vui lòng chọn loại sản phẩm.');
          return;
        }
        const soLuongMoi = Number(duLieu.soLuong) || 0;
        if (cheDo === 'sua' && soLuongMoi > Number(ban.soLuong)) {
          canhBao('Số lượng không hợp lệ', 'Không thể tăng tồn kho ở mục sản phẩm. Hãy nhập hàng qua phiếu nhập.');
          return;
        }
        const lyDoGiamTon = oLyDoGiamTon?.querySelector('textarea').value.trim() ?? '';
        if (cheDo === 'sua' && soLuongMoi < Number(ban.soLuong) && !lyDoGiamTon) {
          canhBao('Thiếu lý do', 'Vui lòng ghi rõ lý do khi giảm số lượng tồn kho.');
          return;
        }
        const duLieuSo = {
          ...duLieu,
          maLoai: Number(duLieu.maLoai),
          gia: Number(String(duLieu.gia ?? '').replace(/\./g, '')) || 0,
          soLuong: soLuongMoi,
          lyDoGiamTon,
          hinhAnh,
        };
        const giaToiThieu = Number(ban?.giaBanToiThieu ?? 0);
        const giaMoi = duLieuSo.gia;
        if (cheDo === 'sua' && giaToiThieu > 0 && giaMoi < giaToiThieu && giaMoi !== Number(ban.gia)) {
          loiGiaBan.textContent = `Giá bán phải từ ${tien(giaToiThieu)} trở lên.`;
          loiGiaBan.hidden = false;
          oGiaBan.setAttribute('aria-invalid', 'true');
          oGiaBan.focus();
          return;
        }

        dangXuLy(nutLuu, true);
        try {
          if (cheDo === 'tao') {
            await api.post('/api/sanpham', duLieuSo);
            thanhCong('Đã thêm sản phẩm mới');
          } else {
            await api.put(`/api/sanpham/${ban.maSP}`, duLieuSo);
            thanhCong('Đã lưu sản phẩm');
          }
          hop.dong();
          await veNoiDung();
          await veThongKe();
        } catch (loi) {
          baoLoiApi(loi);
        } finally {
          dangXuLy(nutLuu, false);
        }
      }

      bieuMau.addEventListener('submit', (suKien) => {
        suKien.preventDefault();
        gui();
      });
    }

    /** Xác nhận xóa / ngừng bán sản phẩm (CN2.3). */
    async function xoaSanPham(ban) {
      const dongY = await xacNhan({
        tieuDe: 'Xóa sản phẩm',
        noiDung: `Xóa "${ban.tenSP}"? Sản phẩm đã phát sinh giao dịch sẽ được chuyển sang trạng thái "Ngừng bán" thay vì xóa.`,
        nhanDongY: 'Xóa / Ngừng bán',
        nguyHiem: true,
      });
      if (!dongY) return;
      try {
        const ketQua = await api.xoa(`/api/sanpham/${ban.maSP}`);
        thanhCong(
          ketQua?.hanhDong === 'ngung-ban' ? 'Đã chuyển sang "Ngừng bán"' : 'Đã xóa sản phẩm',
          ketQua?.thongBao ?? null
        );
        await veNoiDung();
        await veThongKe();
      } catch (loi) {
        baoLoiApi(loi, 'Không xóa được sản phẩm');
      }
    }

    /** Xem chi tiết sản phẩm kèm khuyến mãi và đánh giá (CN2.5). */
    async function moChiTiet(ban) {
      let chiTiet;
      try {
        chiTiet = await api.doc(`/api/sanpham/${ban.maSP}`);
      } catch (loi) {
        baoLoiApi(loi, 'Không tải được chi tiết sản phẩm');
        return;
      }

      const anhChiTiet = chiTiet.hinhAnh ? anhSanPham(chiTiet, 'anh-san-pham-xem-truoc') : null;
      const noiDungAnh = anhChiTiet
        ? el('div', { lop: 'sanpham-anh-chi-tiet' }, [
            anhChiTiet,
            el('a', {
              lop: 'nut nut-trong nut-nho',
              thuocTinh: { href: anhChiTiet.src, target: '_blank', rel: 'noopener noreferrer' },
            }, 'Mở ảnh'),
          ])
        : null;

      const than = el('div', {}, [
        moTaCot([
          { nhan: 'Tên sản phẩm', giaTri: chiTiet.tenSP },
          { nhan: 'Loại', giaTri: chiTiet.tenLoai },
          { nhan: 'Giá niêm yết', giaTri: tien(chiTiet.gia), so: true },
          {
            nhan: 'Giảm giá đang áp dụng',
            giaTri: chiTiet.coKhuyenMai ? tien(chiTiet.giamGia) : 'Không có',
            so: true,
          },
          { nhan: 'Giá bán thực tế', giaTri: tien(chiTiet.giaSauGiam), so: true },
          { nhan: 'Tồn kho', giaTri: `${so(chiTiet.soLuong)} đơn vị`, so: true },
          { nhan: 'Trạng thái', node: nhan(chiTiet.trangThai) },
          { nhan: 'Mô tả', giaTri: chiTiet.moTa },
          { nhan: 'Ảnh sản phẩm', node: noiDungAnh, giaTri: noiDungAnh ? null : chiTiet.hinhAnh },
          {
            nhan: 'Đánh giá khách hàng',
            giaTri: chiTiet.danhGia?.soPhanHoi
              ? `${chiTiet.danhGia.diemTrungBinh}/5 (${chiTiet.danhGia.soPhanHoi} phản hồi)`
              : 'Chưa có đánh giá',
          },
        ]),
        el('h3', {
          vanBan: `Khuyến mãi đang áp dụng (${chiTiet.khuyenMai?.length ?? 0})`,
          thuocTinh: { style: 'margin-top:20px;font-size:14px' },
        }),
        el('div', { thuocTinh: { style: 'margin-top:10px' } }, [
          chiTiet.khuyenMai?.length
            ? bangPhu({
                cot: [
                  { tieuDe: 'Mã', lop: 'so', truong: 'maKM' },
                  { tieuDe: 'Chương trình', truong: 'tenKM' },
                  { tieuDe: 'Giảm', lop: 'so', lay: (dong) => dong.loaiGiam === 'Phần trăm' ? `${dong.giaTriGiam}%` : tien(dong.giaTriGiam) },
                  { tieuDe: 'Bắt đầu', lop: 'so', lay: (dong) => ngay(dong.ngayBatDau) },
                  { tieuDe: 'Kết thúc', lop: 'so', lay: (dong) => ngay(dong.ngayKetThuc) },
                ],
                duLieu: chiTiet.khuyenMai,
              })
            : el('p', { lop: 'mo-chu', vanBan: 'Sản phẩm chưa tham gia chương trình khuyến mãi nào.' }),
        ]),
        chiTiet.lichSuTonKho?.length
          ? el('section', { thuocTinh: { style: 'margin-top:20px' } }, [
              el('h3', { vanBan: 'Lịch sử giảm tồn kho', thuocTinh: { style: 'font-size:14px' } }),
              bangPhu({
                cot: [
                  { tieuDe: 'Tồn kho cũ', lop: 'so', lay: (dong) => so(dong.soLuongCu) },
                  { tieuDe: 'Tồn kho mới', lop: 'so', lay: (dong) => so(dong.soLuongMoi) },
                  { tieuDe: 'Giá vốn/đv', lop: 'so', lay: (dong) => tien(dong.giaVonDonVi) },
                  { tieuDe: 'Tiền lỗ', lop: 'so', lay: (dong) => tien(dong.tienTonThat) },
                  { tieuDe: 'Lý do', truong: 'lyDo' },
                  { tieuDe: 'Thời điểm', lop: 'so', lay: (dong) => new Date(dong.ngayTao).toLocaleString('vi-VN') },
                  { tieuDe: 'Tài khoản', truong: 'tenDangNhap' },
                ],
                duLieu: chiTiet.lichSuTonKho,
              }),
            ])
          : null,
      ]);

      const hop = hopThoai({
        tieuDe: `Chi tiết sản phẩm: ${chiTiet.tenSP}`,
        than,
        rong: true,
        nutChan: [
          nut({ nhan: 'Đóng', lop: 'nut-trong', nghe: () => hop.dong() }),
          nut({
            nhan: 'Sửa sản phẩm',
            bieuTuong: 'sua',
            nghe: () => {
              hop.dong();
              moBieuMau('sua', ban);
            },
          }),
        ],
      });
    }

    /** Hộp thoại danh sách sản phẩm cần nhập thêm (CN2.7). */
    async function moCanhBaoTon() {
      let ketQua;
      try {
        ketQua = await api.doc('/api/sanpham/canh-bao-ton');
      } catch (loi) {
        baoLoiApi(loi, 'Không tải được cảnh báo tồn kho');
        return;
      }

      const hop = hopThoai({
        tieuDe: 'Cảnh báo tồn kho',
        moTa: `Các sản phẩm có tồn kho ≤ ${so(ketQua.nguong)} đơn vị.`,
        than:
          ketQua.items?.length
            ? bangPhu({
                cot: [
                  { tieuDe: 'Mã', lop: 'so', truong: 'maSP' },
                  { tieuDe: 'Sản phẩm', truong: 'tenSP' },
                  { tieuDe: 'Loại', truong: 'tenLoai', lop: 'mo' },
                  { tieuDe: 'Tồn kho', lop: 'so', lay: (dong) => so(dong.soLuong) },
                  {
                    tieuDe: 'Mức độ',
                    dung: (dong) =>
                      dong.mucDo === 'Hết hàng' ? nhan('Hết hàng', 'nhan-do') : nhan('Sắp hết', 'nhan-vang'),
                  },
                ],
                duLieu: ketQua.items,
              })
            : oTrong({
                tieuDe: 'Tồn kho đang ở mức an toàn',
                moTa: 'Không có sản phẩm nào dưới ngưỡng cảnh báo.',
                bieuTuong: 'kho',
              }),
        rong: true,
        nutChan: [nut({ nhan: 'Đóng', lop: 'nut-trong', nghe: () => hop.dong() })],
      });
    }

    /* ----------------------------- THANH CÔNG CỤ ---------------------------- */

    const oTim = el('input', {
      kieu: 'search',
      thuocTinh: { placeholder: 'Tìm sản phẩm/mô tả…' },
      giaTri: trangThai.q,
    });
    let henGio = null;
    oTim.addEventListener('input', () => {
      window.clearTimeout(henGio);
      henGio = window.setTimeout(() => {
        trangThai.q = oTim.value.trim();
        trangThai.page = 1;
        veNoiDung();
      }, 280);
    });
    thanhCongCu.append(
      el('label', { lop: 'truong truong-tim-kiem' }, [el('span', { vanBan: 'Từ khóa' }), oTim])
    );

    const oLoai = el('select', {
      nghe: {
        change: (suKien) => {
          trangThai.maLoai = suKien.target.value;
          trangThai.page = 1;
          veNoiDung();
        },
      },
    });
    oLoai.append(el('option', { vanBan: 'Tất cả loại', thuocTinh: { value: '' } }));
    for (const loai of DU_LIEU.loaiSanPham) {
      oLoai.append(el('option', { vanBan: loai.tenLoai, thuocTinh: { value: String(loai.maLoai) } }));
    }
    thanhCongCu.append(
      el('label', { lop: 'truong truong-ngan' }, [el('span', { vanBan: 'Loại sản phẩm' }), oLoai])
    );

    const oTrangThaiLoc = el('select', {
      nghe: {
        change: (suKien) => {
          trangThai.trangThai = suKien.target.value;
          trangThai.page = 1;
          veNoiDung();
        },
      },
    });
    oTrangThaiLoc.append(el('option', { vanBan: 'Tất cả trạng thái', thuocTinh: { value: '' } }));
    for (const giaTri of danhSach('trangThaiSanPham')) {
      oTrangThaiLoc.append(el('option', { vanBan: giaTri, thuocTinh: { value: giaTri } }));
    }
    thanhCongCu.append(
      el('label', { lop: 'truong truong-ngan' }, [
        el('span', { vanBan: 'Trạng thái' }),
        oTrangThaiLoc,
      ])
    );

    const oChiKhuyenMai = truong({
      ten: 'chiKhuyenMai',
      nhan: 'Chỉ hiện sản phẩm đang giảm giá',
      loai: 'checkbox',
      giaTri: trangThai.chiKhuyenMai,
      nghe: {
        change: (suKien) => {
          trangThai.chiKhuyenMai = suKien.target.checked;
          trangThai.page = 1;
          veNoiDung();
        },
      },
    });
    const oSapHet = truong({
      ten: 'sapHet',
      nhan: 'Chỉ hiện sản phẩm sắp hết',
      loai: 'checkbox',
      giaTri: trangThai.sapHet,
      nghe: {
        change: (suKien) => {
          trangThai.sapHet = suKien.target.checked;
          trangThai.page = 1;
          veNoiDung();
        },
      },
    });
    const oConHang = truong({
      ten: 'conHang',
      nhan: 'Chỉ hiện sản phẩm đang còn hàng',
      loai: 'checkbox',
      giaTri: trangThai.conHang,
      nghe: {
        change: (suKien) => {
          trangThai.conHang = suKien.target.checked;
          trangThai.page = 1;
          veNoiDung();
        },
      },
    });
    const menuLocNhanh = el('details', { lop: 'menu-loc-nhanh' }, [
      el('summary', { vanBan: 'Lọc nhanh' }),
      el('div', { lop: 'menu-loc-nhanh-noi-dung' }, [oChiKhuyenMai, oSapHet, oConHang]),
    ]);
    thanhCongCu.append(menuLocNhanh);

    thanhCongCu.append(el('div', { lop: 'day-khoang-cach' }));

    /** Nút đổi chế độ xem thẻ/bảng; tự vẽ lại chính nó sau mỗi lần bấm. */
    function taoNutDoiKieuXem() {
      const nutDoi = nut({
        nhan: trangThai.kieuXem === 'the' ? 'Xem dạng bảng' : 'Xem dạng thẻ',
        bieuTuong: 'bang-dieu-khien',
        nghe: () => {
          trangThai.kieuXem = trangThai.kieuXem === 'the' ? 'bang' : 'the';
          nutDoi.replaceWith(taoNutDoiKieuXem());
          veNoiDung();
        },
      });
      return nutDoi;
    }

    thanhCongCu.append(
      inputExcelSanPham,
      taoNutDoiKieuXem(),
      nut({
        nhan: 'Xuất Excel',
        bieuTuong: 'tai-xuong',
        lop: 'nut-trong nut-nho nut-xuat-du-lieu',
        nghe: async function () {
          const nutExcel = this;
          dangXuLy(nutExcel, true);
          try {
            const dong = [];
            let page = 1;
            let totalPages = 1;
            do {
              const ketQua = await api.doc('/api/sanpham', {
                page, pageSize: 100, q: trangThai.q, maLoai: trangThai.maLoai,
                trangThai: trangThai.trangThai,
                chiKhuyenMai: trangThai.chiKhuyenMai ? 'true' : '',
                sapHet: trangThai.sapHet ? 'true' : '',
                conHang: trangThai.conHang ? 'true' : '',
                sortBy: trangThai.sortBy, sortDir: trangThai.sortDir,
              });
              dong.push(...(ketQua?.items ?? []));
              totalPages = ketQua?.pagination?.totalPages ?? 1;
              page += 1;
            } while (page <= totalPages);
            await xuatExcel({
              tenTep: `san-pham_${new Date().toISOString().slice(0, 10)}`,
              tenSheet: 'Sản phẩm',
              cot: ['Mã sản phẩm', 'Tên sản phẩm', 'Loại', 'Mã loại', 'Giá bán', 'Tồn kho', 'Trạng thái'],
              dong: dong.map((sp) => [sp.maSP, sp.tenSP, sp.tenLoai, sp.maLoai, Number(sp.gia), Number(sp.soLuong), sp.trangThai]),
            });
            thanhCong('Đã xuất tệp Excel', `${dong.length} sản phẩm.`);
          } catch (loi) {
            baoLoiApi(loi, 'Không xuất được tệp Excel');
          } finally {
            dangXuLy(nutExcel, false);
          }
        },
      }),
      ...(coQuyenQuanLy ? [nut({
        nhan: 'Nhập Excel',
        bieuTuong: 'tai-len',
        lop: 'nut-trong nut-nho nut-xuat-du-lieu',
        nghe: () => inputExcelSanPham.click(),
      })] : []),
      nut({
        nhan: 'Cảnh báo tồn kho',
        bieuTuong: 'canh-bao',
        nghe: () => moCanhBaoTon(),
      }),
      ...(coQuyenQuanLy ? [nut({
        nhan: 'Thêm sản phẩm',
        bieuTuong: 'them',
        chinh: true,
        nghe: () => moBieuMau('tao'),
      })] : [])
    );

    container.append(
      vungThongKe,
      the({
        tieuDe: 'Danh mục sản phẩm',
        ghiChu: 'Giá hiển thị đã trừ khuyến mãi còn hiệu lực.',
        than: el('div', {}, [thanhCongCu, vungNoiDung]),
        lopThan: 'the-than day',
      })
    );

    await veThongKe();
    await veNoiDung();
  },
};
