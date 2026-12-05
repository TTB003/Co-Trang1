/**
 * Khởi tạo cơ sở dữ liệu: tạo database (nếu chưa có) và chạy kịch bản tạo bảng.
 *
 * Cách chạy: node scripts/init-db.js
 */
'use strict';

const db = require('../src/db');
const { database } = require('../src/config');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');

/** Tạo database PostgreSQL nếu chưa tồn tại. */
async function baoDamDatabasePostgres() {
  if (db.getClient() !== 'postgres') return false;
  const { Client } = require('pg');
  const client = new Client({ ...database.postgres, database: 'postgres' });
  try {
    await client.connect();
    const ten = database.postgres.database;
    const daCo = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [ten]);
    if (daCo.rowCount === 0) {
      // The identifier comes from local configuration; quote embedded quotes safely.
      const tenAnToan = ten.replace(/"/g, '""');
      await client.query(`CREATE DATABASE "${tenAnToan}" ENCODING 'UTF8'`);
      console.log(`Đã tạo database "${ten}".`);
      return true;
    }
    console.log(`Database "${ten}" đã tồn tại.`);
    return false;
  } finally {
    await client.end();
  }
}

/** Schema có DROP TABLE CASCADE; chỉ cho phép chạy trên CSDL đã có bảng khi xác nhận rõ. */
async function xacNhanCoSoDuLieuCoBang(daTaoMoi) {
  const bangHienTai = await db.danhSachBang();
  if (daTaoMoi || bangHienTai.length === 0) return;

  if (!process.argv.includes('--reset')) {
    throw new Error(
      `Database "${database.postgres.database}" đã có ${bangHienTai.length} bảng. ` +
      'Schema sẽ xóa toàn bộ các bảng này. Nếu bạn thật sự muốn làm mới database demo, chạy lại với --reset để xác nhận.'
    );
  }
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('Không thể xác nhận xóa database trong chế độ không tương tác. Hãy chạy lệnh trong terminal.');
  }

  const terminal = readline.createInterface({ input: stdin, output: stdout });
  try {
    const answer = await terminal.question(
      `CẢNH BÁO: toàn bộ ${bangHienTai.length} bảng và dữ liệu sẽ bị xóa. ` +
      `Nhập chính xác tên database "${database.postgres.database}" để tiếp tục: `
    );
    if (answer.trim() !== database.postgres.database) {
      throw new Error('Tên database không khớp; đã hủy, không thay đổi dữ liệu.');
    }
  } finally {
    terminal.close();
  }
}

async function main() {
  const thongTin = db.thongTinKetNoi();
  console.log(`Hệ CSDL: ${thongTin.he} — ${thongTin.moTa}`);

  const daTaoMoi = await baoDamDatabasePostgres();
  await db.init();
  await xacNhanCoSoDuLieuCoBang(daTaoMoi);
  await db.initSchema();

  const bang = await db.danhSachBang();
  console.log(`Đã tạo ${bang.length} bảng: ${bang.join(', ')}`);
  console.log('Khởi tạo cơ sở dữ liệu thành công.');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('LỖI KHỞI TẠO CSDL:', error.message);
    process.exit(1);
  });
