/**
 * Bảng chọn mặt hàng dùng chung cho phiếu nhập hàng và đơn hàng.
 *
 * Mỗi dòng gồm: chọn sản phẩm, số lượng, đơn giá (tùy chọn) và thành tiền.
 * Người dùng có thể thêm dòng, xóa dòng; số lượng và đơn giá nhập trực tiếp.
 */
'use strict';

import { so, tien } from './format.js';
import { el, nutBieuTuong, xoaHet } from './ui.js';

/** Định dạng số cho ô nhập: 15000 -> "15.000". */
function dinhDangSoO(giaTri) {
  const so_ = Number(String(giaTri ?? '').replace(/\./g, '').replace(/[^\d-]/g, ''));
  return Number.isFinite(so_) && so_ !== 0 ? so(so_) : '';
}

/** Đọc số từ ô nhập có dấu phân cách nghìn. */
function docSoO(giaTri) {
  const chuSo = String(giaTri ?? '').replace(/\./g, '').replace(/[^\d-]/g, '');
  const so_ = Number(chuSo);
  return Number.isFinite(so_) ? so_ : 0;
}

/**
 * Tạo bảng chọn mặt hàng.
 * @param {object} tuyChon
 * @param {Array<{maSP:number, tenSP:string, gia:number, tonKho?:number}>} tuyChon.danhSachSanPham
 * @param {boolean} [tuyChon.hienDonGia] hiện cột đơn giá (phiếu nhập cần, đơn hàng lấy giá bán)
 * @param {Array<{maSP:number, soLuong:number, donGia?:number}>} [tuyChon.giaTriBanDau]
 * @param {(dong:object) => void} [tuyChon.khiDoi] gọi lại mỗi khi bảng thay đổi
 * @returns {{ el: HTMLElement, layChiTiet: Function, tongTien: Function }}
 */
export function taoBangMatHang(tuyChon = {}) {
  const {
    danhSachSanPham = [],
    hienDonGia = true,
    giaTriBanDau = [],
    khiDoi = null,
    layGiaMacDinh = null,
    anChonSanPham = false,
    anNutXoa = false,
    choPhepDongRong = true,
  } = tuyChon;

  const bangSanPham = new Map(danhSachSanPham.map((sp) => [Number(sp.maSP), sp]));
  const vungDong = el('div', {});
  const vungTong = el('div', { lop: 'bang-tong' });
  const hop = el('div', {});

  /** Gọi lại hàm theo dõi sau mỗi thay đổi. */
  function thayDoi() {
    if (khiDoi) khiDoi({ tongTien: tinhTongTien(), soDong: demDong() });
  }

  /** Tính tổng tiền của toàn bộ dòng hợp lệ. */
  function tinhTongTien() {
    let tong = 0;
    for (const dong of vungDong.querySelectorAll('.gio-hang-dong')) {
      const soLuong = docSoO(dong.querySelector('[data-vai-tro="soLuong"]')?.value);
      const donGia = hienDonGia
        ? docSoO(dong.querySelector('[data-vai-tro="donGia"]')?.value)
        : giaCuaDong(dong);
      tong += soLuong * donGia;
    }
    return tong;
  }

  /** Giá bán của sản phẩm đang chọn trong một dòng. */
  function giaCuaDong(dong) {
    const maSP = Number(dong.querySelector('[data-vai-tro="maSP"]')?.value);
    const sanPham = bangSanPham.get(maSP);
    return Number(sanPham?.giaSauGiam ?? sanPham?.gia ?? 0);
  }

  /** Đếm số dòng đang có. */
  function demDong() {
    return vungDong.querySelectorAll('.gio-hang-dong').length;
  }

  /** Vẽ lại phần tổng tiền. */
  function veTong() {
    xoaHet(vungTong);
    const tong = tinhTongTien();
    vungTong.append(
      el('div', { lop: 'dong-tong tong-cuoi' }, [
        el('span', { vanBan: 'Tổng cộng' }),
        el('span', { lop: 'so', vanBan: tien(tong) }),
      ])
    );
  }

  /** Cập nhật thành tiền của một dòng. */
  function capNhatDong(dong) {
    const soLuong = docSoO(dong.querySelector('[data-vai-tro="soLuong"]')?.value);
    const donGia = hienDonGia
      ? docSoO(dong.querySelector('[data-vai-tro="donGia"]')?.value)
      : giaCuaDong(dong);
    const oThanhTien = dong.querySelector('[data-vai-tro="thanhTien"]');
    if (oThanhTien) oThanhTien.textContent = tien(soLuong * donGia);
    veTong();
    thayDoi();
  }

  /** Tạo một dòng mặt hàng. */
  function taoDong(giaTri = {}) {
    const oChon = el('select', {
      thuocTinh: { 'data-vai-tro': 'maSP' },
      nghe: {
        change: (suKien) => {
          const maSP = Number(suKien.target.value);
          const sp = bangSanPham.get(maSP);
          const oDonGia = dong.querySelector('[data-vai-tro="donGia"]');
          if (oDonGia && sp) oDonGia.value = dinhDangSoO(layGiaMacDinh ? layGiaMacDinh(sp) : sp.gia);
          const oTenSP = dong.querySelector('[data-vai-tro="tenSanPham"]');
          if (oTenSP) oTenSP.textContent = sp?.tenSP ?? '';
          const oTon = dong.querySelector('[data-vai-tro="tonKho"]');
          if (oTon && sp) {
            oTon.textContent = sp.tonKho === undefined || sp.tonKho === null ? '' : `Tồn: ${so(sp.tonKho)}`;
          }
          capNhatDong(dong);
        },
      },
    });
    oChon.append(el('option', { vanBan: '— Chọn sản phẩm —', thuocTinh: { value: '' } }));
    for (const sp of danhSachSanPham) {
      const dangChon = Number(giaTri.maSP) === Number(sp.maSP);
      oChon.append(
        el('option', {
          vanBan: sp.tenSP,
          thuocTinh: { value: String(sp.maSP), selected: dangChon },
        })
      );
    }
    if (anChonSanPham) oChon.hidden = true;
    const sanPhamBanDau = bangSanPham.get(Number(giaTri.maSP));

    const oSoLuong = el('input', {
      thuocTinh: { 'data-vai-tro': 'soLuong', inputmode: 'numeric', placeholder: 'SL' },
    });
    oSoLuong.value = giaTri.soLuong ? dinhDangSoO(giaTri.soLuong) : '1';
    const loiSoLuong = el('small', { lop: 'loi-truong-so', thuocTinh: { role: 'alert', hidden: true } });

    const oDonGia = hienDonGia
      ? el('input', { thuocTinh: { 'data-vai-tro': 'donGia', inputmode: 'numeric', placeholder: 'Đơn giá' } })
      : null;
    if (oDonGia) {
      const giaMacDinh = giaTri.donGia ?? (sanPhamBanDau ? (layGiaMacDinh ? layGiaMacDinh(sanPhamBanDau) : sanPhamBanDau.gia) : 0);
      oDonGia.value = giaMacDinh ? dinhDangSoO(giaMacDinh) : '';
    }
    const loiDonGia = oDonGia ? el('small', { lop: 'loi-truong-so', thuocTinh: { role: 'alert', hidden: true } }) : null;

    const capNhatLoiDong = (hienLoi = false) => {
      const coSanPham = Boolean(Number(oChon.value));
      const soLuong = docSoO(oSoLuong.value);
      const loiSL = coSanPham && (!oSoLuong.value.trim() || !Number.isInteger(soLuong) || soLuong < 1)
        ? 'Số lượng phải là số nguyên từ 1 trở lên.' : '';
      loiSoLuong.textContent = loiSL;
      loiSoLuong.hidden = !loiSL || !hienLoi;
      oSoLuong.setAttribute('aria-invalid', String(Boolean(loiSL && hienLoi)));
      if (oDonGia && loiDonGia) {
        const donGia = docSoO(oDonGia.value);
        const loiGia = coSanPham && (!oDonGia.value.trim() || !Number.isInteger(donGia) || donGia < 0)
          ? 'Đơn giá phải là số nguyên từ 0 trở lên.' : '';
        loiDonGia.textContent = loiGia;
        loiDonGia.hidden = !loiGia || !hienLoi;
        oDonGia.setAttribute('aria-invalid', String(Boolean(loiGia && hienLoi)));
      }
      return !loiSL && (!oDonGia || !loiDonGia || !loiDonGia.textContent);
    };

    const dong = el('div', { lop: 'gio-hang-dong' }, [
      el('div', { lop: 'ten-mon' }, [
        oChon,
        anChonSanPham ? el('span', { thuocTinh: { 'data-vai-tro': 'tenSanPham' }, vanBan: sanPhamBanDau?.tenSP ?? '' }) : null,
        el('small', { thuocTinh: { 'data-vai-tro': 'tonKho' } }),
      ]),
      el('label', { lop: 'truong' }, [el('span', { vanBan: 'Số lượng' }), oSoLuong, loiSoLuong]),
      oDonGia
        ? el('label', { lop: 'truong cot-an-hep' }, [el('span', { vanBan: 'Đơn giá' }), oDonGia, loiDonGia])
        : el('span', { lop: 'cot-an-hep' }),
      el('label', { lop: 'truong' }, [
        el('span', { vanBan: 'Thành tiền' }),
        el('span', { lop: 'o-chi-doc so', thuocTinh: { 'data-vai-tro': 'thanhTien' }, vanBan: '0 ₫' }),
      ]),
      !anNutXoa ? nutBieuTuong({
        bieuTuong: 'xoa',
        nhan: 'Xóa dòng',
        nghe: () => {
          dong.remove();
          if (demDong() === 0) taoDong();
          veTong();
          thayDoi();
        },
      }) : null,
    ]);

    for (const o of [oSoLuong, oDonGia]) {
      if (!o) continue;
      o.addEventListener('input', (suKien) => {
        suKien.target.value = dinhDangSoO(suKien.target.value);
        capNhatLoiDong(true);
        capNhatDong(dong);
      });
      o.addEventListener('blur', () => capNhatLoiDong(true));
    }
    oChon.addEventListener('change', () => capNhatLoiDong(true));

    return dong;
  }

  /** Thêm một dòng mới vào cuối bảng. */
  function themDong(giaTri = {}) {
    vungDong.append(taoDong(giaTri));
  }

  function themSanPham(maSP) {
    const id = Number(maSP);
    if (!bangSanPham.has(id)) return;
    if ([...vungDong.querySelectorAll('[data-vai-tro="maSP"]')].some((o) => Number(o.value) === id)) return;
    const sp = bangSanPham.get(id);
    themDong({ maSP: id, soLuong: 1, donGia: layGiaMacDinh ? layGiaMacDinh(sp) : 0 });
    veTong();
    thayDoi();
  }

  function xoaSanPham(maSP) {
    const id = Number(maSP);
    for (const dong of [...vungDong.querySelectorAll('.gio-hang-dong')]) {
      if (Number(dong.querySelector('[data-vai-tro="maSP"]')?.value) === id) dong.remove();
    }
    veTong();
    thayDoi();
  }

  /** Đọc danh sách mặt hàng hiện tại (bỏ các dòng chưa chọn sản phẩm). */
  function layChiTiet() {
    const ketQua = [];
    for (const dong of vungDong.querySelectorAll('.gio-hang-dong')) {
      const maSP = Number(dong.querySelector('[data-vai-tro="maSP"]').value);
      if (!maSP) continue;
      const soLuong = docSoO(dong.querySelector('[data-vai-tro="soLuong"]').value);
      const donGia = hienDonGia
        ? docSoO(dong.querySelector('[data-vai-tro="donGia"]').value)
        : giaCuaDong(dong);
      ketQua.push({ maSP, soLuong, donGia });
    }
    return ketQua;
  }

  function kiemTra() {
    const dongLoi = [];
    for (const dong of vungDong.querySelectorAll('.gio-hang-dong')) {
      if (!Number(dong.querySelector('[data-vai-tro="maSP"]')?.value)) continue;
      const soLuong = dong.querySelector('[data-vai-tro="soLuong"]');
      const donGia = dong.querySelector('[data-vai-tro="donGia"]');
      const giaTriSL = docSoO(soLuong?.value);
      const giaTriGia = donGia ? docSoO(donGia.value) : 0;
      const loiSL = !soLuong?.value.trim() || !Number.isInteger(giaTriSL) || giaTriSL < 1;
      const loiGia = Boolean(donGia && (!donGia.value.trim() || !Number.isInteger(giaTriGia) || giaTriGia < 0));
      for (const input of [soLuong, donGia].filter(Boolean)) {
        input.dispatchEvent(new Event('blur'));
      }
      if (loiSL || loiGia) dongLoi.push(loiSL ? soLuong : donGia);
    }
    if (dongLoi.length) {
      dongLoi[0].focus();
      return false;
    }
    return true;
  }

  hop.append(
    el('div', { lop: 'bang-truot' }, [
      el('div', { lop: 'gio-hang-dau' }, [
        el('span', { vanBan: 'Mặt hàng' }),
        el('span', { vanBan: 'Số lượng' }),
        hienDonGia ? el('span', { lop: 'cot-an-hep', vanBan: 'Đơn giá' }) : el('span', { lop: 'cot-an-hep' }),
        el('span', { vanBan: 'Thành tiền' }),
        el('span', {}),
      ]),
    ]),
    vungDong,
    vungTong
  );

  if (!anNutXoa) {
    hop.append(el('div', { lop: 'nhom-nut', thuocTinh: { style: 'margin-top:10px' } }, [
      el('button', {
        lop: 'nut nut-trong nut-nho',
        kieu: 'button',
        vanBan: '+ Thêm dòng mặt hàng',
        nghe: () => {
          themDong();
          veTong();
          thayDoi();
        },
      }),
    ]));
  }

  if (Array.isArray(giaTriBanDau) && giaTriBanDau.length > 0) {
    for (const dong of giaTriBanDau) themDong(dong);
  } else if (choPhepDongRong) {
    themDong();
  }
  veTong();

  return { el: hop, layChiTiet, kiemTra, tongTien: tinhTongTien, themSanPham, xoaSanPham };
}
