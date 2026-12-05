/**
 * Trang NHÓM 9 — Quản lý chương trình khuyến mãi (CN9.1 → CN9.6).
 */
'use strict';

import { api } from '../api.js';
import { ngay, ngayChoInput, tien } from '../format.js';
import {
  bangPhu,
  baoLoiApi,
  canhBao,
  dangXuLy,
  danhSachChon,
  el,
  hopThoai,
  layDaChon,
  moTaCot,
  nhan,
  nut,
  thanhCong,
  xacNhan,
} from '../ui.js';
import { taoTrangCrud, cotSo, cotTrangThai } from '../trang-crud.js';

/**
 * Trạng thái khuyến mãi — phải khớp hằng số TRANG_THAI_KM
 * trong src/models/promotion.model.js phía máy chủ.
 */
const TRANG_THAI_KHUYEN_MAI = ['Đang diễn ra', 'Đã kết thúc', 'Tạm dừng'];
const hienThiGiaTriGiam = (ban) => ban.loaiGiam === 'Phần trăm'
  ? `${ban.giaTriGiam}% / sản phẩm`
  : `${tien(ban.giaTriGiam)} / sản phẩm`;

/** Tải toàn bộ sản phẩm để chọn khi áp dụng khuyến mãi. */
async function layTatCaSanPham() {
  const ketQua = await api.doc('/api/sanpham', { pageSize: 100, trangThai: 'Đang bán' });
  return Array.isArray(ketQua?.items) ? ketQua.items : [];
}

/** Mở hộp thoại áp dụng khuyến mãi cho một danh sách sản phẩm. */
async function moApDung(ban, veBang) {
  let tatCaSanPham;
  let danhSachLoai;
  let chiTiet;
  try {
    [tatCaSanPham, danhSachLoai, chiTiet] = await Promise.all([
      layTatCaSanPham(),
      api.doc('/api/loaisanpham', { pageSize: 100 }).then((du) => du?.items ?? []),
      api.doc(`/api/khuyenmai/${ban.maKM}`),
    ]);
  } catch (loi) {
    baoLoiApi(loi, 'Không tải được dữ liệu khuyến mãi');
    return;
  }

  const dangApDung = new Set((chiTiet.sanPham ?? []).map((sp) => Number(sp.maSP)));
  const muc = tatCaSanPham.map((sp) => ({
    giaTri: sp.maSP,
    nhan: `${dangApDung.has(Number(sp.maSP)) ? '✓ Đang áp dụng · ' : ''}${sp.tenSP} — ${tien(sp.gia)}`,
  }));

  const khoiChon = danhSachChon({ ten: 'danhSachMaSP', cacMuc: muc, dangChon: [...dangApDung] });
  const chonLoai = el('select', {});
  chonLoai.append(
    el('option', { vanBan: 'Chọn loại sản phẩm', thuocTinh: { value: '', disabled: true, selected: true } }),
    el('option', { vanBan: 'Tất cả loại sản phẩm', thuocTinh: { value: '*' } })
  );
  for (const loai of danhSachLoai) {
    chonLoai.append(el('option', { vanBan: loai.tenLoai, thuocTinh: { value: String(loai.maLoai) } }));
  }
  const sanPhamTheoMa = new Map(tatCaSanPham.map((sp) => [Number(sp.maSP), sp]));
  const timSanPham = el('input', {
    kieu: 'search',
    thuocTinh: { placeholder: 'Tìm tên sản phẩm...', 'aria-label': 'Tìm sản phẩm áp dụng khuyến mãi' },
  });
  // Vừa mở hộp thoại: hiện mọi sản phẩm nhưng chưa tự tích sản phẩm nào.
  for (const oChon of khoiChon.querySelectorAll('input[type="checkbox"]')) {
    oChon.closest('label').hidden = false;
  }
  for (const oChon of khoiChon.querySelectorAll('input[type="checkbox"]')) {
    const maSP = Number(oChon.value);
    if (dangApDung.has(maSP)) oChon.disabled = true;
  }
  const chuanHoaTimKiem = (giaTri) => giaTri
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  const capNhatDanhSach = (tuDongChon = false) => {
    const giaTriLoai = chonLoai.value;
    const chonTatCa = giaTriLoai === '*';
    const maLoai = giaTriLoai && !chonTatCa ? Number(giaTriLoai) : null;
    const tuKhoa = chuanHoaTimKiem(timSanPham.value.trim());
    for (const oChon of khoiChon.querySelectorAll('input[type="checkbox"]')) {
      const sanPham = sanPhamTheoMa.get(Number(oChon.value));
      const khopLoai = !giaTriLoai || chonTatCa || Number(sanPham?.maLoai) === maLoai;
      const khopTen = !tuKhoa || chuanHoaTimKiem(sanPham?.tenSP ?? '').includes(tuKhoa);
      const dangHien = Boolean(khopLoai && khopTen);
      oChon.closest('label').hidden = !dangHien;
      // Khi đổi loại, tự tích các sản phẩm đang hiện và khớp cả từ khóa tìm kiếm.
      if (tuDongChon && dangHien && !oChon.disabled) oChon.checked = true;
    }
  };
  chonLoai.addEventListener('change', () => capNhatDanhSach(true));
  timSanPham.addEventListener('input', () => capNhatDanhSach());

  const than = el('div', {}, [
    moTaCot([
      { nhan: 'Chương trình', giaTri: chiTiet.tenKM },
      { nhan: 'Giá trị giảm', giaTri: hienThiGiaTriGiam(chiTiet), so: true },
      { nhan: 'Thời gian', giaTri: `${ngay(chiTiet.ngayBatDau)} → ${ngay(chiTiet.ngayKetThuc)}` },
      { nhan: 'Sản phẩm đang áp dụng', giaTri: `${chiTiet.soSanPham} sản phẩm`, so: true },
    ]),
    el('p', {
      lop: 'mo-chu nho-chu',
      vanBan:
        'Tích các sản phẩm cần thêm vào chương trình. Sản phẩm đang chạy chương trình khác sẽ được bỏ qua và báo lại.',
      thuocTinh: { style: 'margin-top:14px' },
    }),
    el('div', { lop: 'khuyenmai-bo-loc-san-pham' }, [
      el('label', { lop: 'truong truong-ngan' }, [
        el('span', { vanBan: 'Lọc theo loại sản phẩm' }),
        chonLoai,
      ]),
      el('label', { lop: 'truong khuyenmai-tim-san-pham' }, [
        el('span', { vanBan: 'Tìm sản phẩm' }),
        timSanPham,
      ]),
    ]),
    el('div', { thuocTinh: { style: 'margin-top:10px' } }, [khoiChon]),
  ]);

  const nutLuu = nut({
    nhan: 'Áp dụng cho sản phẩm đã chọn',
    bieuTuong: 'tick',
    chinh: true,
    nghe: () => gui(),
  });

  const hop = hopThoai({
    tieuDe: 'Áp dụng khuyến mãi cho sản phẩm',
    moTa: `Mã chương trình ${ban.maKM}`,
    than,
    nutChan: [nut({ nhan: 'Đóng', lop: 'nut-trong', nghe: () => hop.dong() }), nutLuu],
    rong: true,
  });

  async function gui() {
    const danhSachMaSP = layDaChon(khoiChon).filter((ma) => !dangApDung.has(ma));
    if (danhSachMaSP.length === 0) {
      canhBao('Chưa chọn sản phẩm', 'Hãy tích ít nhất một sản phẩm chưa nằm trong chương trình.');
      return;
    }
    try {
      dangXuLy(nutLuu, true);
      const kiemTra = await api.post(`/api/khuyenmai/${ban.maKM}/kiem-tra-ap-dung`, { danhSachMaSP });
      dangXuLy(nutLuu, false);
      if (kiemTra.xungDot?.length) {
        moXacNhanChuyen(kiemTra.xungDot, danhSachMaSP);
        return;
      }
      await apDung(danhSachMaSP, []);
    } catch (loi) {
      baoLoiApi(loi);
    } finally {
      dangXuLy(nutLuu, false);
    }
  }

  function moXacNhanChuyen(xungDot, danhSachMaSP) {
    const danhSachChuyen = new Set(xungDot.map((muc) => Number(muc.maSP)));
    const danhSach = el('div', { lop: 'khuyenmai-xac-nhan-chuyen' }, xungDot.map((muc) => {
      const oTich = el('input', { kieu: 'checkbox', thuocTinh: { checked: true } });
      oTich.value = String(muc.maSP);
      oTich.dataset.maSanPham = String(muc.maSP);
      oTich.addEventListener('change', () => {
        if (oTich.checked) danhSachChuyen.add(Number(muc.maSP));
        else danhSachChuyen.delete(Number(muc.maSP));
      });
      return el('label', { lop: 'khuyenmai-xac-nhan-chuyen-item' }, [
        oTich,
        el('span', {}, [
          el('strong', { vanBan: muc.tenSP }),
          el('small', { vanBan: `Đang thuộc chương trình: ${muc.tenKMHienTai}` }),
        ]),
      ]);
    }));
    const hopXacNhan = hopThoai({
      tieuDe: 'Sản phẩm đang có khuyến mãi',
      moTa: 'Tích sản phẩm muốn chuyển sang chương trình mới. Bỏ tích để giữ nguyên chương trình hiện tại.',
      than: el('div', {}, [
        el('p', { vanBan: `Có ${xungDot.length} sản phẩm đang nằm trong chương trình khác:` }),
        danhSach,
      ]),
      rong: true,
      nutChan: [
        nut({ nhan: 'Hủy bỏ', lop: 'nut-trong', nghe: () => hopXacNhan.dong() }),
        nut({
          nhan: 'Tiếp tục',
          bieuTuong: 'tick',
          chinh: true,
          nghe: async () => {
            hopXacNhan.dong();
            await apDung(danhSachMaSP, [...danhSachChuyen]);
          },
        }),
      ],
    });
  }

  async function apDung(danhSachMaSP, danhSachChuyen) {
    dangXuLy(nutLuu, true);
    try {
      const ketQua = await api.post(`/api/khuyenmai/${ban.maKM}/ap-dung`, { danhSachMaSP, danhSachChuyen });
      const soBoQua = ketQua?.boQua?.length ?? 0;
      thanhCong(
        `Đã thêm ${ketQua?.soThem ?? 0} sản phẩm vào chương trình`,
        soBoQua
          ? `${soBoQua} sản phẩm bị bỏ qua: ${ketQua.boQua
              .slice(0, 3)
              .map((mucBoQua) => mucBoQua.tenSP)
              .join(', ')}${soBoQua > 3 ? '…' : ''}`
          : null
      );
      hop.dong();
      await veBang();
    } catch (loi) {
      baoLoiApi(loi);
    } finally {
      dangXuLy(nutLuu, false);
    }
  }
}

/** Mở hộp thoại xem chi tiết chương trình khuyến mãi. */
async function moChiTiet(ban) {
  let chiTiet;
  try {
    chiTiet = await api.doc(`/api/khuyenmai/${ban.maKM}`);
  } catch (loi) {
    baoLoiApi(loi, 'Không tải được chi tiết khuyến mãi');
    return;
  }

  const than = el('div', {}, [
    moTaCot([
      { nhan: 'Tên chương trình', giaTri: chiTiet.tenKM },
      { nhan: 'Mô tả', giaTri: chiTiet.moTa },
      { nhan: 'Giá trị giảm', giaTri: hienThiGiaTriGiam(chiTiet), so: true },
      { nhan: 'Ngày bắt đầu', giaTri: ngay(chiTiet.ngayBatDau), so: true },
      { nhan: 'Ngày kết thúc', giaTri: ngay(chiTiet.ngayKetThuc), so: true },
      { nhan: 'Trạng thái', node: nhan(chiTiet.trangThai) },
      {
        nhan: 'Đang hiệu lực',
        node: chiTiet.dangHieuLuc
          ? nhan('Có', 'nhan-xanh')
          : nhan('Không', 'nhan-trung-tinh'),
      },
    ]),
    el('h3', {
      vanBan: `Sản phẩm áp dụng (${chiTiet.sanPham?.length ?? 0})`,
      thuocTinh: { style: 'margin-top:22px;font-size:14px' },
    }),
    el('div', { thuocTinh: { style: 'margin-top:10px' } }, [
      chiTiet.sanPham?.length
        ? bangPhu({
            cot: [
              { tieuDe: 'Mã', lop: 'so', truong: 'maSP' },
              { tieuDe: 'Sản phẩm', truong: 'tenSP' },
              { tieuDe: 'Loại', truong: 'tenLoai', lop: 'mo' },
              { tieuDe: 'Giá gốc', lop: 'so', lay: (dong) => tien(dong.gia) },
              { tieuDe: 'Giá sau giảm', lop: 'so', lay: (dong) => tien(dong.giaSauGiam) },
            ],
            duLieu: chiTiet.sanPham,
          })
        : el('p', { lop: 'mo-chu', vanBan: 'Chương trình chưa áp dụng cho sản phẩm nào.' }),
    ]),
  ]);

  const hop = hopThoai({
    tieuDe: `Chi tiết khuyến mãi: ${chiTiet.tenKM}`,
    moTa: `Mã chương trình ${chiTiet.maKM}`,
    than,
    rong: true,
    nutChan: [nut({ nhan: 'Đóng', lop: 'nut-trong', nghe: () => hop.dong() })],
  });
}

/** Kết thúc sớm một khuyến mãi. */
async function ketThucSom(ban, veBang) {
  const dongY = await xacNhan({
    tieuDe: 'Kết thúc sớm khuyến mãi',
    noiDung: `Chương trình "${ban.tenKM}" sẽ kết thúc ngay hôm nay và không còn được áp dụng cho đơn hàng mới.`,
    nhanDongY: 'Kết thúc ngay',
    nguyHiem: true,
  });
  if (!dongY) return;
  try {
    await api.post(`/api/khuyenmai/${ban.maKM}/ket-thuc-som`, {});
    thanhCong('Đã kết thúc chương trình khuyến mãi');
    await veBang();
  } catch (loi) {
    baoLoiApi(loi);
  }
}

/** Màn hình quản lý khuyến mãi. */
export const manHinh = taoTrangCrud({
  ma: 'khuyenmai',
  tieuDe: 'Khuyến mãi',
  moTa: 'Chương trình giảm giá theo sản phẩm và khoảng thời gian hiệu lực.',
  bieuTuong: 'khuyen-mai',
  quyen: 'promotion.view',
  duongDanApi: '/api/khuyenmai',
  tenKhoa: 'maKM',
  truongHienThi: 'tenKM',
  nhanThem: 'Tạo chương trình',
  tenTepCsv: 'khuyen-mai',

  boLoc: [{ ten: 'trangThai', nhan: 'Trạng thái', muc: TRANG_THAI_KHUYEN_MAI }],

  cot: [
    { tieuDe: 'Mã', truong: 'maKM', lop: 'so' },
    { tieuDe: 'Tên chương trình', truong: 'tenKM', lop: 'manh' },
    { tieuDe: 'Giá trị giảm', lop: 'so', lay: hienThiGiaTriGiam },
    { tieuDe: 'Bắt đầu', lop: 'so', lay: (ban) => ngay(ban.ngayBatDau) },
    { tieuDe: 'Kết thúc', lop: 'so', lay: (ban) => ngay(ban.ngayKetThuc) },
    cotSo('Số sản phẩm', 'soSanPham'),
    {
      tieuDe: 'Hiệu lực',
      dung: (ban) =>
        ban.dangHieuLuc
          ? nhan('Đang hiệu lực', 'nhan-xanh')
          : nhan('Không hiệu lực', 'nhan-trung-tinh'),
    },
    cotTrangThai('Trạng thái', 'trangThai'),
  ],

  truong: [
    {
      ten: 'tenKM',
      nhan: 'Tên chương trình',
      loai: 'text',
      batBuoc: true,
      goiY: 'Ví dụ: Giảm giá cà phê pha máy tháng 11',
      thuocTinh: { maxlength: 150 },
    },
    {
      ten: 'loaiGiam',
      nhan: 'Cách giảm giá',
      loai: 'select',
      batBuoc: true,
      giaTriMacDinh: 'Tiền',
      tuyChon: { muc: ['Tiền', 'Phần trăm'] },
      goiY: 'Chọn giảm một số tiền cố định hoặc giảm theo phần trăm giá bán.',
    },
    {
      ten: 'giaTriGiam',
      nhan: 'Giá trị giảm (đồng / sản phẩm)',
      loai: 'number',
      so: true,
      batBuoc: true,
      goiY: 'Số tiền giảm tối thiểu 5.000đ trên mỗi sản phẩm.',
      thuocTinh: { min: 5000, step: 1, placeholder: 'Tối thiểu 5.000 ₫' },
    },
    {
      ten: 'ngayBatDau',
      nhan: 'Ngày bắt đầu',
      loai: 'date',
      batBuoc: true,
      giaTriMacDinh: ngayChoInput(new Date()),
    },
    {
      ten: 'ngayKetThuc',
      nhan: 'Ngày kết thúc',
      loai: 'date',
      batBuoc: true,
      goiY: 'Phải bằng hoặc sau ngày bắt đầu và không nhỏ hơn hôm nay.',
    },
    {
      ten: 'trangThai',
      nhan: 'Trạng thái',
      loai: 'select',
      batBuoc: true,
      giaTriMacDinh: TRANG_THAI_KHUYEN_MAI[0],
      tuyChon: { muc: TRANG_THAI_KHUYEN_MAI },
      goiY: 'Chỉ chương trình "Đang diễn ra" trong thời gian hiệu lực mới được áp dụng.',
    },
    {
      ten: 'moTa',
      nhan: 'Mô tả',
      loai: 'textarea',
      rong: true,
      thuocTinh: { maxlength: 255 },
    },
  ],

  sauKhiTaoBieuMau: (form) => {
    const loaiGiam = form.querySelector('[name="loaiGiam"]');
    const giaTri = form.querySelector('[name="giaTriGiam"]');
    const truongGiaTri = giaTri?.closest('.truong');
    const nhanGiaTri = truongGiaTri?.querySelector(':scope > span > span');
    const goiY = truongGiaTri?.querySelector('.goi-y');
    const capNhat = (kiemTraGiaTri = false) => {
      const laPhanTram = loaiGiam?.value === 'Phần trăm';
      if (!giaTri) return;
      if (nhanGiaTri) nhanGiaTri.textContent = laPhanTram ? 'Giảm (%)' : 'Giá trị giảm (đồng / sản phẩm)';
      giaTri.min = laPhanTram ? '1' : '5000';
      if (laPhanTram) giaTri.max = '100';
      else giaTri.removeAttribute('max');
      giaTri.placeholder = laPhanTram ? 'Từ 1 đến 100%' : 'Tối thiểu 5.000 ₫';
      if (goiY) goiY.textContent = laPhanTram
        ? 'Nhập phần trăm nguyên từ 1% đến 100%.'
        : 'Số tiền giảm tối thiểu 5.000đ trên mỗi sản phẩm.';
      if (kiemTraGiaTri) giaTri.dispatchEvent(new Event('input', { bubbles: true }));
    };
    loaiGiam?.addEventListener('change', () => capNhat(true));
    capNhat();
  },

  truocKhiGui: (duLieu) => {
    if (duLieu.ngayBatDau) duLieu.ngayBatDau = ngayChoInput(duLieu.ngayBatDau);
    if (duLieu.ngayKetThuc) duLieu.ngayKetThuc = ngayChoInput(duLieu.ngayKetThuc);
    return duLieu;
  },

  thaoTacThem: [
    {
      nhan: 'Áp dụng sản phẩm',
      bieuTuong: 'them',
      thucHien: (ban, veBang) => moApDung(ban, veBang),
    },
    {
      nhan: 'Kết thúc sớm',
      bieuTuong: 'gio',
      thucHien: (ban, veBang) => ketThucSom(ban, veBang),
    },
  ],

  hanhDongThem: [
    {
      nhan: 'Chi tiết',
      bieuTuong: 'ho-so',
      thucHien: (ban) => moChiTiet(ban),
    },
  ],
});
