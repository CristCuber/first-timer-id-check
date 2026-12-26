# คู่มือผู้ดูแลระบบ

ไทย | [English](operations.md)

สำหรับคนที่ดูแลเว็บจริง ส่วนโค้ดอธิบายไว้ใน[คู่มือผู้พัฒนา](development.th.md)

## เว็บจริง

| | |
|---|---|
| ที่อยู่ | https://first-timer.thailand-check-in.workers.dev |
| ทำงานบน | Cloudflare แผนฟรี: Worker `first-timer` ฐานข้อมูล D1 `first-timer` และ R2 bucket `first-timer-photos` |
| การเข้าสู่ระบบ | OAuth application ในเว็บ WCA |
| งานประจำคืน | ตี 1 เวลาไทย (`0 18 * * *` ในเวลา UTC) |

ต้องมีสิทธิ์เข้าบัญชี Cloudflare, WCA application และ repo นี้ ในเครื่องให้รัน `npx wrangler login` 1 ครั้ง

## Deploy

1. `npm test`
2. รวมเข้า `main` เพื่อให้ `main` ตรงกับเว็บจริงเสมอ
3. `npm run deploy` ระบบใช้ไฟล์ใหม่ใน `migrations/` กับฐานข้อมูลจริงก่อน แล้วจึงอัปโหลดโค้ด
4. เปิดฟอร์มของงานใดงานหนึ่ง และ `/staff` ดูว่าใช้ได้

อย่า deploy ระหว่างที่มีงานกำลังตรวจเอกสาร ยกเว้นเพื่อแก้ปัญหาที่ทำให้ทำงานต่อไม่ได้

## ย้อนการ deploy

```
npx wrangler rollback
```

คำสั่งนี้กลับไปเวอร์ชันก่อนหน้า แต่ไม่ย้อนการแก้ฐานข้อมูล หลังจากนั้นต้องแก้ `main` ด้วย ไม่อย่างนั้นปัญหาจะกลับมาใน deploy ครั้งถัดไป

## เก็บอะไร นานแค่ไหน

| ข้อมูล | ที่เก็บ | ถึงเมื่อไร |
|---|---|---|
| รูปเอกสาร | R2 bucket ที่ไม่เปิดสาธารณะ | 22 วันหลังวันแข่งวันสุดท้าย |
| ชื่อ อีเมล เบอร์โทร เวลาที่ส่ง | D1 | วันเดียวกัน |
| ผู้ช่วยของงาน และ hash ของรหัสที่ยังไม่ใช้ | D1 | วันเดียวกัน หรือเมื่อถูกถอนสิทธิ์ (เข้าไม่ได้ทันที) |
| ข้อความหมายเหตุ | D1 | วันเดียวกัน |
| วันเกิดของผู้แข่งใหม่ เฉพาะงานที่มีผู้ช่วย | D1 | วันเดียวกัน หรือเมื่อถอนผู้ช่วยคนสุดท้าย |
| ผลตรวจของคนที่ไม่อยู่ในรายชื่อ WCA | D1 | วันเดียวกัน |
| ผลตรวจของคนในรายชื่อ WCA: WCA user คนไหน ผล ข้อที่ไม่ตรง ใครตรวจ เมื่อไร | D1 | 82 วันหลังวันแข่งวันสุดท้าย |
| WCA user ID ของเจ้าหน้าที่ที่เข้าสู่ระบบ และงานที่ดูแล | D1 | คืนแรกหลังการเข้าสู่ระบบหมดเวลา |
| ชื่อและวันของงานแข่ง | D1 | ไม่ลบ |

ฟอร์มและ[ประกาศความเป็นส่วนตัว](https://first-timer.thailand-check-in.workers.dev/privacy)บอกไว้ว่า 30 และ 90 วัน ระบบลบก่อนกำหนด 8 วัน เพราะ D1 ยังกู้แถวที่ลบแล้วได้อีก 7 วัน และเผื่อไว้ 1 วันถ้างานลบไม่สำเร็จ

ไฟล์ Excel ที่เจ้าหน้าที่ดาวน์โหลด และเอกสารที่ส่งทางอีเมลถึง Delegate ไม่ได้อยู่ในระบบ เจ้าหน้าที่ต้องลบเอง

## งานประจำคืน

ดูผลได้ใน Cloudflare dashboard: Workers & Pages > `first-timer` ในส่วน cron triggers และ logs ถ้าทำงานปกติ log จะมี `data deleted for:` ตามด้วยงานที่ลบ ซึ่งส่วนใหญ่เป็นรายการว่าง

ถ้าลบงานหนึ่งไม่ได้ งานอื่นยังถูกลบตามปกติ รอบนั้นจะแสดงว่าล้มเหลว และระบบจะลองใหม่คืนถัดไป **ล้มเหลว 1 คืนยังอยู่ในเวลาที่บอกผู้แข่งไว้ ถ้าล้มเหลว 2 คืนติดกัน ต้องแก้ภายในวันนั้น** ข้อความ error บอกชื่องานและสาเหตุ

## Log

- แบบสด: `npx wrangler tail`
- ย้อนหลัง: ดู logs ของ Worker ใน Cloudflare dashboard ซึ่งเก็บไม่เกิน 7 วัน

## เมื่อมีปัญหา

| อาการ | สาเหตุที่เป็นไปได้ และวิธีแก้ |
|---|---|
| เว็บล่มทั้งหมด | ดู https://www.cloudflarestatus.com และ log ถ้าเริ่มเป็นหลัง deploy ให้ย้อนเวอร์ชัน |
| รายชื่อหรืองานไม่ขึ้น | เว็บ WCA ล่มหรือเปลี่ยน API ผู้แข่งพิมพ์ชื่อเองได้ และเจ้าหน้าที่ตรวจจากเอกสารตัวจริงได้ |
| ไม่มีใครเข้าสู่ระบบด้วย WCA ได้ | log จะมี `WCA refused the login` ถ้าเป็น `invalid_client` แปลว่า ID หรือ secret ผิด ถ้าไม่ใช่ ให้ดู redirect URI ผู้ช่วยที่ใช้รหัสยังเข้าได้ |
| "ยังไม่ได้ตั้งค่าการเข้าสู่ระบบของเว็บนี้" | ไม่มี `WCA_CLIENT_ID` หรือ `WCA_CLIENT_SECRET` |
| "มีคนส่งพร้อมกันหลายคน" | มีการส่งเกิน 40 ครั้งใน 1 นาทีจาก IP เดียวกัน รอ 1 นาทีก็หาย ค่านี้คือ `SUBMIT_LIMIT` ใน `wrangler.jsonc` |
| งานหนึ่งไม่รับฟอร์มเพิ่ม (คำตอบเป็น `full`) | งานนั้นมีครบ 1,000 ครั้งแล้ว ดูก่อนว่ามีคนส่งป่วนหรือไม่ ก่อนเพิ่ม `MAX_PER_COMPETITION` ใน `src/submit.js` |

## Secret

`WCA_CLIENT_ID`, `WCA_CLIENT_SECRET` และ `SESSION_SECRET` อยู่ใน Cloudflare และเปิดดูค่าเดิมไม่ได้ ห้ามใส่ใน git ถ้าจะเปลี่ยน ใช้ `npx wrangler secret put <ชื่อ>`

- **WCA secret หลุด:** สร้างใหม่ใน WCA application แล้วใส่ค่าใหม่ที่นี่
- **`SESSION_SECRET` หลุด:** ใส่ข้อความสุ่มใหม่ ทุกคนจะถูกออกจากระบบ และผู้ช่วยที่ใช้รหัสต้องขอรหัสใหม่

## กู้ฐานข้อมูล

D1 ย้อนกลับไปเวลาใดก็ได้ใน 7 วันที่ผ่านมา

```
npx wrangler d1 time-travel restore first-timer --timestamp=<เวลา เช่น 2027-01-24T03:00:00Z>
```

คำสั่งนี้แทนที่ฐานข้อมูลทั้งหมด ข้อมูลที่ส่งและผลตรวจหลังเวลานั้นจะหาย และข้อมูลส่วนตัวที่ลบไปแล้วจะกลับมา งานประจำคืนจะลบอีกครั้งตอนตี 1 ต้องตามดูว่าลบจริง **รูปกู้คืนไม่ได้**

## เมื่อมีคนขอดูหรือขอลบข้อมูล

ยังไม่มีปุ่มสำหรับเรื่องนี้ ต้องทำเอง คำขอจะมาทางอีเมลที่อยู่ในประกาศความเป็นส่วนตัว ก่อนอื่นต้องแน่ใจว่าคนที่ขอเป็นเจ้าของข้อมูลหรือผู้ปกครอง

หาข้อมูลที่ส่งมา

```
npx wrangler d1 execute first-timer --remote --command "SELECT id, competition_id, wca_user_id, wca_name, doc_name, email, phone, photo_key, datetime(submitted_at / 1000, 'unixepoch', '+7 hours') AS sent FROM submissions WHERE email = '<อีเมล>'"
```

หาผลตรวจ `person_key` คือ `u` ตามด้วย `wca_user_id` ที่ได้ข้างบน หรือ `s` ตามด้วย `id` ถ้าไม่มี

```
npx wrangler d1 execute first-timer --remote --command "SELECT * FROM checks WHERE person_key = '<person_key>'"
```

ดึงรูป

```
npx wrangler r2 object get first-timer-photos/<photo_key> --remote --file photo.jpg
```

ลบรูป แล้วลบแถวของรูปนั้น รูปที่ลบแล้วกู้ไม่ได้ ต้องดูค่าให้ถูกก่อน

```
npx wrangler r2 object delete first-timer-photos/<photo_key> --remote
```

```
npx wrangler d1 execute first-timer --remote --command "DELETE FROM submissions WHERE id = '<id>'"
```

ถ้าคำขอรวมถึงผลตรวจและวันเกิด ให้ลบแถวใน `checks` และ `birthdates` (ด้วย `wca_user_id`) ด้วย วันเกิดจะกลับมาเมื่อผู้ดูแลงานเปิดหน้านี้ ถ้าคนนั้นยังสมัครอยู่ และให้แจ้งเจ้าหน้าที่ของงานลบไฟล์ Excel กับอีเมลด้วย

คำสั่งลบทั้งสองยังไม่เคยลองใช้ ให้ลองกับฟอร์มที่คุณส่งเองก่อน

## ติดตั้งเว็บใหม่

1. `npx wrangler login`
2. `npx wrangler d1 create first-timer` แล้วนำ `database_id` ที่ได้ไปใส่ใน `wrangler.jsonc`
3. เปิด R2 ใน Cloudflare dashboard (Storage & databases > R2) แล้วรัน `npx wrangler r2 bucket create first-timer-photos` อย่าเปิดให้เข้าถึงแบบสาธารณะ
4. `npm run deploy` จะแสดงที่อยู่ของเว็บ
5. สร้าง application ที่ https://www.worldcubeassociation.org/oauth/applications ใส่ redirect URI เป็น `<ที่อยู่เว็บ>/auth/callback` และ scopes เป็น `public manage_competitions`
6. ใส่ secret แต่ละคำสั่งจะถามค่า
   - `npx wrangler secret put WCA_CLIENT_ID`
   - `npx wrangler secret put WCA_CLIENT_SECRET`
   - `npx wrangler secret put SESSION_SECRET` (ข้อความสุ่มยาว ๆ เช่น ผลของ `openssl rand -base64 32`)

ถ้าที่อยู่เว็บเปลี่ยน ให้แก้ใน `docs/` ด้วย และพิมพ์ QR ใหม่

## ความเสี่ยงที่มีอยู่

- **มีผู้ดูแลคนเดียว** ถ้าผู้ทำ application ไม่อยู่ จะไม่มีใคร deploy หรือเข้าถึงข้อมูลได้ ควรมีคนที่สองที่เข้า Cloudflare, WCA application และ repo นี้ได้
- **คำขอเรื่องข้อมูลส่วนตัวต้องทำเอง** ตามขั้นตอนข้างบน
- **ไม่มีข้อมูลสำรองนอกจาก 7 วันของ D1** และไม่มีสำรองของรูปเลย ตั้งใจให้เป็นแบบนี้ เพราะข้อมูลสำรองจะอยู่นานเกินเวลาที่บอกไว้ว่าจะลบ
