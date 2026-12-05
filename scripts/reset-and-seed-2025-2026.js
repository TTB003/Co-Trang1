/**
 * Preserve the current database as a named backup, rebuild the demo database,
 * and add a cost-covered transaction history from 2025-01-01 through 2026-11-10.
 * Run: npm run reset:seed:2025-2026
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const db = require('../src/db');
const auth = require('../src/core/auth');
const systemService = require('../src/models/system.model');
const reportService = require('../src/models/report.model');
const seed = require('../src/db/seed');
const {
  ROLES,
  TRANG_THAI_DH,
  TRANG_THAI_NV,
  TRANG_THAI_PNH,
  TRANG_THAI_SP,
  config,
} = require('../src/config');

const CUSTOMER_COUNT = 24;
const FIRST_DAY = new Date(Date.UTC(2025, 0, 1));
const LAST_DAY = new Date(Date.UTC(2026, 10, 10));
const CUSTOMER_NAMES = [
  'Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Lê Thanh Hằng', 'Phạm Gia Huy',
  'Võ Ngọc Lan', 'Đặng Hoàng Nam', 'Bùi Thảo Nhi', 'Đỗ Thành Đạt',
  'Hồ Mỹ Duyên', 'Ngô Tuấn Kiệt', 'Dương Khánh Linh', 'Lý Đức Minh',
  'Phan Thu Trang', 'Trương Nhật Quang', 'Mai Phương Thảo', 'Cao Anh Tuấn',
  'Huỳnh Bảo Châu', 'Vũ Thanh Tùng', 'Đinh Ngọc Hà', 'Tạ Minh Khang',
  'Châu Hoài An', 'Đoàn Quốc Việt', 'Tôn Như Quỳnh', 'Lâm Hải Đăng',
];
const ADDRESSES = [
  '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  '25 Lê Lợi, Quận Hải Châu, TP. Đà Nẵng',
  '18 Trần Phú, Quận Hoàn Kiếm, TP. Hà Nội',
  '41 Nguyễn Văn Cừ, Quận Ninh Kiều, TP. Cần Thơ',
  '36 Lê Duẩn, TP. Buôn Ma Thuột, Đắk Lắk',
  '22 Phan Chu Trinh, TP. Hội An, Quảng Nam',
];

function rng(seedValue) {
  let state = seedValue >>> 0;
  return (max) => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state % max;
  };
}

function sqlDate(date, hour = 0, minute = 0) {
  const value = new Date(date);
  value.setUTCHours(hour, minute, 0, 0);
  return value.toISOString().slice(0, 19).replace('T', ' ');
}

function quarterKey(date) {
  const value = String(date).slice(0, 10);
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return `${year}-Q${Math.ceil(month / 3)}`;
}

function quarterStart(key) {
  const [yearText, quarterText] = key.split('-Q');
  const year = Number(yearText);
  const month = (Number(quarterText) - 1) * 3;
  return sqlDate(new Date(Date.UTC(year, month, 1)), 0, 1);
}

function taoDonHangDuLieu(sanPham, tatCaSanPham, khachHang, nhanVienBanHang, random) {
  const sanPhamTheoMa = new Map(tatCaSanPham.map((item) => [Number(item.maSP), item]));
  const ketQua = [];
  let ngay = new Date(FIRST_DAY);
  let ngayIndex = 0;
  while (ngay <= LAST_DAY) {
    const soDonTrongNgay = random(100) < 42 ? 2 : 1;
    for (let slot = 0; slot < soDonTrongNgay; slot += 1) {
      const soMatHang = 1 + random(Math.min(3, sanPham.length));
      const chon = new Set();
      while (chon.size < soMatHang) chon.add(random(sanPham.length));
      const chiTiet = [...chon].map((viTri) => {
        const sp = sanPham[viTri];
        const soLuong = 1 + random(3);
        const donGia = Number(sp.gia);
        return {
          maSP: Number(sp.maSP),
          soLuong,
          donGia,
          thanhTien: soLuong * donGia,
        };
      });
      const khach = khachHang[(ngayIndex * 2 + slot) % khachHang.length];
      const nhan = nhanVienBanHang[(ngayIndex + slot) % nhanVienBanHang.length];
      const gio = 8 + random(13);
      ketQua.push({
        maKH: khach.maKH,
        maNV: nhan.maNV,
        ngayDat: sqlDate(ngay, gio, random(60)),
        hinhThuc: random(3) === 0 ? 'Giao hàng' : 'Tại quán',
        phuongThucThanhToan: random(2) === 0 ? 'Tiền mặt' : 'Chuyển khoản',
        diaChiGiaoHang: null,
        ghiChu: null,
        chiTiet,
        tienHang: chiTiet.reduce((sum, item) => sum + item.thanhTien, 0),
      });
    }
    ngay.setUTCDate(ngay.getUTCDate() + 1);
    ngayIndex += 1;
  }
  return { orders: ketQua, sanPhamTheoMa };
}

async function taoKhachHangLichSu() {
  const ketQua = [];
  for (let index = 0; index < CUSTOMER_COUNT; index += 1) {
    const sdt = `098700${String(index + 1).padStart(4, '0')}`;
    const ngayDangKy = sqlDate(new Date(Date.UTC(2024, 11, 1 + (index % 20), 9 + (index % 8))));
    const khach = await db.run(
      `INSERT INTO KHACHHANG (hoTen, sdt, email, ngaySinh, gioiTinh, diaChi, soThich,
                              diemTichLuy, trangThai, ngayDangKy)
       VALUES (:hoTen, :sdt, :email, :ngaySinh, :gioiTinh, :diaChi, :soThich,
               0, :trangThai, :ngayDangKy)`,
      {
        hoTen: CUSTOMER_NAMES[index],
        sdt,
        email: `khachhang.${sdt}@gmail.com`,
        ngaySinh: `${1985 + (index % 19)}-${String(1 + (index % 12)).padStart(2, '0')}-${String(3 + (index % 24)).padStart(2, '0')}`,
        gioiTinh: index % 2 === 0 ? 'Nữ' : 'Nam',
        diaChi: ADDRESSES[index % ADDRESSES.length],
        soThich: null,
        trangThai: 'Hoạt động',
        ngayDangKy,
      }
    );
    const maKH = Number(khach.lastInsertRowid);
    await auth.createAccount({
      tenDangNhap: sdt,
      matKhau: seed.MAT_KHAU_KHACH_HANG,
      vaiTro: ROLES.CUSTOMER,
      maKH,
    });
    await db.run('UPDATE TAIKHOAN SET ngayTao = :ngayTao WHERE maKH = :maKH', {
      ngayTao: ngayDangKy,
      maKH,
    });
    await db.run(
      `INSERT INTO DIACHIGIAOHANG (maKH, tenGoiNho, diaChi, sdtNhanHang, laMacDinh, ngayTao)
       VALUES (:maKH, :tenGoiNho, :diaChi, :sdtNhanHang, TRUE, :ngayTao)`,
      {
        maKH,
        tenGoiNho: 'Nhà riêng',
        diaChi: ADDRESSES[index % ADDRESSES.length],
        sdtNhanHang: sdt,
        ngayTao: ngayDangKy,
      }
    );
    ketQua.push({ maKH, diemTichLuy: 0 });
  }
  return ketQua;
}

async function chenPhieuNhapTheoQuy(orders, sanPhamTheoMa, nhanVienKho, nhaCungCap) {
  const nhuCau = new Map();
  for (const order of orders) {
    const key = quarterKey(order.ngayDat);
    if (!nhuCau.has(key)) nhuCau.set(key, new Map());
    const theoSanPham = nhuCau.get(key);
    for (const item of order.chiTiet) {
      theoSanPham.set(item.maSP, (theoSanPham.get(item.maSP) ?? 0) + item.soLuong);
    }
  }

  const donHangCu = await db.all(
    `SELECT d.ngayDat, ct.maSP, ct.soLuong
       FROM DONHANG d JOIN CHITIETDONHANG ct ON ct.maDH = d.maDH
      WHERE d.trangThai <> :daHuy`,
    { daHuy: TRANG_THAI_DH[4] }
  );
  for (const order of donHangCu) {
    const key = quarterKey(order.ngayDat);
    if (!nhuCau.has(key)) nhuCau.set(key, new Map());
    const theoSanPham = nhuCau.get(key);
    const maSP = Number(order.maSP);
    theoSanPham.set(maSP, (theoSanPham.get(maSP) ?? 0) + Number(order.soLuong));
  }

  const keys = [...nhuCau.keys()].sort();
  let tongPhieu = 0;
  let tongTienNhap = 0;
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    const items = [...nhuCau.get(key)].map(([maSP, soLuong]) => {
      const sp = sanPhamTheoMa.get(Number(maSP));
      if (!sp) throw new Error(`Không tìm thấy sản phẩm #${maSP} để lập phiếu nhập.`);
      const soLuongNhap = Math.ceil(soLuong * 1.1);
      const donGia = Math.max(1, Math.round(Number(sp.gia) * 0.52));
      return { maSP, soLuong: soLuongNhap, donGia, thanhTien: soLuongNhap * donGia };
    });
    const thanhTien = items.reduce((sum, item) => sum + item.thanhTien, 0);
    const receipt = await db.run(
      `INSERT INTO PHIEUNGUONHANG (maNCC, maNV, ngayNhap, tongTien, trangThai)
       VALUES (:maNCC, :maNV, :ngayNhap, :tongTien, :trangThai)`,
      {
        maNCC: nhaCungCap[index % nhaCungCap.length].maNCC,
        maNV: nhanVienKho.maNV,
        ngayNhap: quarterStart(key),
        tongTien: thanhTien,
        trangThai: TRANG_THAI_PNH[1],
      }
    );
    for (const item of items) {
      await db.run(
        `INSERT INTO CTPNH (maPNH, maSP, soLuong, donGia, thanhTien)
         VALUES (:maPNH, :maSP, :soLuong, :donGia, :thanhTien)`,
        { maPNH: receipt.lastInsertRowid, ...item }
      );
    }
    tongPhieu += 1;
    tongTienNhap += thanhTien;
  }
  return { tongPhieu, tongTienNhap };
}

async function chenDonHangVaDiem(orders, customers) {
  const customerById = new Map(customers.map((customer) => [Number(customer.maKH), customer]));
  let soChiTiet = 0;
  let tongDoanhThu = 0;
  for (const order of orders) {
    const orderResult = await db.run(
      `INSERT INTO DONHANG (maKH, maNV, ngayDat, tongTien, tienHang, diemSuDung, tienGiamDiem,
                            hinhThuc, phuongThucThanhToan, diaChiGiaoHang, ghiChu, trangThai)
       VALUES (:maKH, :maNV, :ngayDat, :tongTien, :tienHang, 0, 0,
               :hinhThuc, :phuongThucThanhToan, :diaChiGiaoHang, :ghiChu, :trangThai)`,
      {
        maKH: order.maKH,
        maNV: order.maNV,
        ngayDat: order.ngayDat,
        tongTien: order.tienHang,
        tienHang: order.tienHang,
        hinhThuc: order.hinhThuc,
        phuongThucThanhToan: order.phuongThucThanhToan,
        diaChiGiaoHang: order.hinhThuc === 'Giao hàng' ? ADDRESSES[order.maKH % ADDRESSES.length] : null,
        ghiChu: null,
        trangThai: TRANG_THAI_DH[3],
      }
    );
    const maDH = Number(orderResult.lastInsertRowid);
    const soDiem = order.chiTiet.reduce((sum, item) => sum + item.soLuong, 0);
    for (const item of order.chiTiet) {
      await db.run(
        `INSERT INTO CHITIETDONHANG (maDH, maSP, soLuong, donGia, thanhTien)
         VALUES (:maDH, :maSP, :soLuong, :donGia, :thanhTien)`,
        { maDH, ...item }
      );
      soChiTiet += 1;
    }
    await db.run(
      `INSERT INTO LICHSUDIEM (maKH, maDH, soDiem, loaiGD, ghiChu, ngayGD)
       VALUES (:maKH, :maDH, :soDiem, :loaiGD, :ghiChu, :ngayGD)`,
      {
        maKH: order.maKH,
        maDH,
        soDiem,
        loaiGD: 'Cộng',
        ghiChu: `Cộng ${soDiem} điểm từ sản phẩm trong đơn hàng #${maDH}`,
        ngayGD: order.ngayDat,
      }
    );
    const customer = customerById.get(Number(order.maKH));
    customer.diemTichLuy += soDiem;
    tongDoanhThu += order.tienHang;
  }
  for (const customer of customers) {
    await db.run(
      `UPDATE KHACHHANG SET diemTichLuy = :diemTichLuy WHERE maKH = :maKH`,
      customer
    );
  }
  return { soChiTiet, tongDoanhThu };
}

async function capNhatTonKho() {
  const rows = await db.all(
    `SELECT sp.maSP,
            COALESCE((SELECT SUM(ct.soLuong) FROM CTPNH ct JOIN PHIEUNGUONHANG p ON p.maPNH = ct.maPNH
                      WHERE ct.maSP = sp.maSP AND p.trangThai = :hoanThanh), 0)
            - COALESCE((SELECT SUM(ct.soLuong) FROM CHITIETDONHANG ct JOIN DONHANG d ON d.maDH = ct.maDH
                        WHERE ct.maSP = sp.maSP AND d.trangThai <> :daHuy), 0) AS soLuong
       FROM SANPHAM sp`,
    { hoanThanh: TRANG_THAI_PNH[1], daHuy: TRANG_THAI_DH[4] }
  );
  for (const row of rows) {
    const tonKho = Number(row.soLuong);
    if (tonKho < 0) throw new Error(`Tồn kho âm ở sản phẩm #${row.maSP}; dừng trước khi báo hoàn tất.`);
    await db.run('UPDATE SANPHAM SET soLuong = :tonKho WHERE maSP = :maSP', {
      tonKho,
      maSP: row.maSP,
    });
    await db.run(
      'UPDATE SANPHAM SET trangThai = :hetHang WHERE maSP = :maSP AND soLuong = 0',
      { hetHang: TRANG_THAI_SP[2], maSP: row.maSP }
    );
    await db.run(
      `UPDATE SANPHAM SET trangThai = :dangBan
        WHERE maSP = :maSP AND soLuong > 0 AND trangThai = :hetHangCheck`,
      { dangBan: TRANG_THAI_SP[0], hetHangCheck: TRANG_THAI_SP[2], maSP: row.maSP }
    );
  }
}

async function main() {
  await db.init();
  const lichSuSaoLuu = await db.all(
    'SELECT tenFile, ghiChu, kichThuoc, thoiDiem FROM NHATKYSAOLUU ORDER BY maNK'
  );
  const banSaoTruocKhiLamMoi = await systemService.saoLuuCsdl(
    'Giữ nguyên dữ liệu trước khi tạo bộ giao dịch 2025-2026',
    'Trước khi tạo dữ liệu 2025-2026'
  );
  const lichSuSauSaoLuu = await db.all(
    'SELECT tenFile, ghiChu, kichThuoc, thoiDiem FROM NHATKYSAOLUU ORDER BY maNK'
  );
  const cacMucLichSu = [...lichSuSaoLuu, ...lichSuSauSaoLuu]
    .filter((row, index, all) => all.findIndex((item) => item.tenFile === row.tenFile) === index);

  console.log(`Đã tạo bản giữ nguyên dữ liệu cũ: ${banSaoTruocKhiLamMoi.tenFile}`);
  const thongKeNen = await seed.seedAll({ reset: true });

  for (const row of cacMucLichSu) {
    if (!fs.existsSync(path.join(config.backupDir, row.tenFile))) continue;
    await db.run(
      `INSERT INTO NHATKYSAOLUU (tenFile, ghiChu, kichThuoc, thoiDiem)
       VALUES (:tenFile, :ghiChu, :kichThuoc, :thoiDiem)`,
      row
    );
  }

  const thongKe = await db.transaction(async () => {
    const random = rng(20251111);
    const tatCaSanPham = await db.all('SELECT maSP, tenSP, gia, trangThai FROM SANPHAM WHERE gia > 0 ORDER BY maSP');
    const sanPham = tatCaSanPham.filter((item) => item.trangThai === TRANG_THAI_SP[0]);
    const nhanVienBan = await db.all(
      `SELECT maNV FROM NHANVIEN
        WHERE trangThai = :trangThai AND (chucVu = :banHang OR chucVu = :quanLy)
        ORDER BY maNV`,
      {
        trangThai: TRANG_THAI_NV[0],
        banHang: 'Nhân viên bán hàng',
        quanLy: 'Quản lý',
      }
    );
    const nhanVienKho = await db.get(
      `SELECT maNV FROM NHANVIEN
        WHERE trangThai = :trangThai AND (chucVu = :kho OR chucVu = :quanLy)
        ORDER BY CASE WHEN chucVu = :kho THEN 0 ELSE 1 END, maNV LIMIT 1`,
      { trangThai: TRANG_THAI_NV[0], kho: 'Nhân viên kho', quanLy: 'Quản lý' }
    );
    const nhaCungCap = await db.all(
      `SELECT maNCC FROM NHACUNGCAP WHERE trangThai = :trangThai ORDER BY maNCC`,
      { trangThai: 'Đang hợp tác' }
    );
    if (!sanPham.length || !nhanVienBan.length || !nhanVienKho || !nhaCungCap.length) {
      throw new Error('Thiếu sản phẩm, nhân viên bán hàng/kho hoặc nhà cung cấp đang hợp tác.');
    }

    const customers = await taoKhachHangLichSu();
    const { orders, sanPhamTheoMa } = taoDonHangDuLieu(
      sanPham,
      tatCaSanPham,
      customers,
      nhanVienBan,
      random
    );
    const nhap = await chenPhieuNhapTheoQuy(orders, sanPhamTheoMa, nhanVienKho, nhaCungCap);
    const ban = await chenDonHangVaDiem(orders, customers);
    await capNhatTonKho();

    return {
      ngayBatDau: '2025-01-01',
      ngayKetThuc: '2026-11-10',
      khachHangLichSu: customers.length,
      donHangLichSu: orders.length,
      chiTietDonLichSu: ban.soChiTiet,
      phieuNhapTheoQuy: nhap.tongPhieu,
      tienNhapTheoQuy: nhap.tongTienNhap,
      doanhThuLichSu: ban.tongDoanhThu,
    };
  });

  const baoCao2025 = await reportService.thongKeDoanhThu({ kieu: 'nam', nam: 2025 });
  const baoCao2026 = await reportService.thongKeDoanhThu({ kieu: 'nam', nam: 2026 });
  console.log(JSON.stringify({
    duLieuNen: thongKeNen,
    duLieuHaiNam: thongKe,
    baoCaoLoiNhuan: {
      nam2025: baoCao2025.tongQuan.loiNhuanGop,
      nam2026: baoCao2026.tongQuan.loiNhuanGop,
      giaVonThieu2025: baoCao2025.tongQuan.giaVonThieuDonVi,
      giaVonThieu2026: baoCao2026.tongQuan.giaVonThieuDonVi,
      thuTruChiNhap2025: baoCao2025.tongQuan.doanhThuTruChiNhapHang,
      thuTruChiNhap2026: baoCao2026.tongQuan.doanhThuTruChiNhapHang,
    },
    snapshotTruocKhiLamMoi: banSaoTruocKhiLamMoi.tenFile,
  }, null, 2));

  if (baoCao2025.tongQuan.loiNhuanGop == null || baoCao2026.tongQuan.loiNhuanGop == null) {
    throw new Error('Dữ liệu đã tạo nhưng báo cáo FIFO vẫn thiếu giá vốn ở một trong hai năm.');
  }
}

main()
  .catch((error) => {
    console.error(`Không thể tạo lại dữ liệu 2025-2026: ${error.stack ?? error.message}`);
    process.exitCode = 1;
  })
  .finally(() => db.closeDb());
