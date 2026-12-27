# ฟอร์มยืนยันตัวตนผู้แข่งใหม่ WCA

ไทย | [English](README.md)

ใช้ยืนยันตัวตนผู้แข่งใหม่ในงานแข่ง WCA ที่ไทย (WCA Regulation 2e) แทน Google Form เดิม ใช้ได้ทั้งภาษาไทยและอังกฤษ

**เว็บจริง:** https://first-timer.thailand-check-in.workers.dev

- **ผู้แข่ง** สแกน QR เลือกชื่อ ถ่ายรูปเอกสาร แล้วส่ง ไม่ต้องเข้าสู่ระบบ
- **Delegate และผู้จัด** เข้าสู่ระบบด้วย WCA ที่ `/staff` เทียบเอกสารกับข้อมูล WCA แล้วบันทึกผล และเพิ่มผู้ช่วยของแต่ละงานได้
- **ผู้ช่วยตรวจ** ตรวจเอกสารได้เหมือนกัน แต่ไม่เห็นอีเมลและเบอร์โทร เข้าสู่ระบบด้วย WCA หรือรหัส

ระบบลบรูปและข้อมูลเองภายใน 30 วันหลังจบงาน และลบผลตรวจภายใน 90 วัน

## เอกสาร

| คุณคือ | อ่าน |
|---|---|
| คนตรวจเอกสารหน้างาน | [คู่มือคนตรวจเอกสาร](https://first-timer.thailand-check-in.workers.dev/guide) |
| Delegate หรือผู้จัด | [คู่มือ Delegate และผู้จัด](https://first-timer.thailand-check-in.workers.dev/guide#manager) |
| คนที่จะแก้โค้ด | [คู่มือผู้พัฒนา](docs/development.th.md) |
| คนที่ดูแลเว็บจริง | [คู่มือผู้ดูแลระบบ](docs/operations.th.md) |
| คนที่จะตั้งเว็บสำหรับประเทศตัวเอง | [ตั้งเว็บสำหรับประเทศอื่น](docs/new-country.th.md) |

## ลองใช้กับข้อมูลสมมติ

ต้องมี Node.js 22.19 ขึ้นไป ไม่ต้องมีบัญชี Cloudflare หรือ WCA

```
npm install
npm run demo
```

จากนั้นเปิดฟอร์มที่ http://localhost:8787/?c=TestCubeOpen หรือหน้าเจ้าหน้าที่ที่ http://localhost:8787/staff

## License

[MIT](LICENSE)
