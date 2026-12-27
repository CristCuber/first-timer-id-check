# คู่มือผู้พัฒนา

ไทย | [English](development.md)

สำหรับคนที่จะมาแก้โค้ดต่อ ส่วนการติดตั้ง deploy และดูแลเว็บจริงอยู่ใน[คู่มือผู้ดูแลระบบ](operations.th.md)

## เริ่มต้น

ต้องมี Node.js 22.19 ขึ้นไป

```
npm install
npm run demo
```

demo คือระบบทั้งหมดที่ใช้ข้อมูลสมมติและเว็บ WCA จำลอง ไม่ต้องมีบัญชี Cloudflare หรือ WCA และเริ่มจากฐานข้อมูลว่างทุกครั้ง

| ที่อยู่ | คืออะไร |
|---|---|
| http://localhost:8787/?c=TestCubeOpen | ฟอร์มผู้แข่ง |
| http://localhost:8787/staff | หน้าเจ้าหน้าที่ เข้าสู่ระบบได้โดยไม่ต้องใช้รหัสผ่าน |
| http://localhost:8787/guide | คู่มือคนตรวจ ส่วนของ Delegate และผู้จัดคือ `/guide#manager` |
| http://127.0.0.1:8790/be-helper | ให้การเข้าสู่ระบบครั้งต่อไปเป็นผู้ช่วย `/be-organizer` และ `/be-delegate` ใช้แบบเดียวกัน |
| http://localhost:8787/__scheduled | สั่งงานลบข้อมูลประจำคืน |
| http://127.0.0.1:8790/messages | ข้อความที่จะส่งเข้า Discord |

`npm run dev` ใช้กับ WCA จริง ต้องมีไฟล์ `.dev.vars` ที่คัดลอกจาก `.dev.vars.example` และ application ใน WCA ที่ตั้ง redirect URI เป็น `http://localhost:8787/auth/callback`

## โครงสร้าง

Cloudflare Worker ตัวเดียวให้บริการทั้งหน้าเว็บและ API หน้าเว็บเป็น HTML, CSS และ JavaScript modules ธรรมดา ไม่มี framework และไม่มีขั้นตอน build ข้อมูลอยู่ใน D1 (SQLite) รูปอยู่ใน R2 bucket ที่ไม่เปิดสาธารณะ

```mermaid
flowchart LR
  phone["มือถือผู้แข่ง<br>/"]
  staff["เครื่องเจ้าหน้าที่<br>/staff"]
  cron["ทุกคืน 01:00<br>scheduled()"]
  worker["Cloudflare Worker"]
  d1[("D1<br>ข้อมูลและผลตรวจ")]
  r2[("R2<br>รูปเอกสาร")]
  wca["WCA"]
  phone -->|"โหลดรายชื่อ ส่งฟอร์ม"| worker
  staff -->|"ดูรายชื่อและรูป บันทึกผล"| worker
  staff -.->|"หน้าเข้าสู่ระบบ"| wca
  cron -->|"ลบที่ครบกำหนด"| worker
  worker --> d1
  worker --> r2
  worker -->|"งาน รายชื่อ สิทธิ์"| wca
  worker -->|"แจ้งเตือน"| discord["Discord"]
```

หน้าเว็บไม่เรียก API ของ WCA เอง ทุกคำขอผ่าน Worker เส้นประคือการเปิดหน้าเข้าสู่ระบบของ WCA ในเบราว์เซอร์

| ที่ไหน | ทำอะไร |
|---|---|
| `src/index.js` | route ทั้งหมด การตรวจ origin และจุดเริ่มของงานประจำคืน |
| `src/submit.js` | รับข้อมูลจากฟอร์ม |
| `src/staff.js` | เข้าสู่ระบบด้วย WCA สิทธิ์การเห็นข้อมูล รายชื่อ รูป และผลตรวจ |
| `src/helpers.js`, `src/codes.js` | ผู้ช่วยตรวจ และรหัสของผู้ช่วยที่ไม่มีบัญชี WCA |
| `src/session.js` | คุกกี้ session ที่เข้ารหัสไว้ |
| `src/wca.js` | ทุกคำขอที่ส่งไป WCA |
| `src/deletions.js` | การลบข้อมูลรายคนโดย Delegate |
| `src/alert.js` | ข้อความถึงผู้ดูแลระบบใน Discord |
| `src/cleanup.js`, `src/dates.js` | ลบอะไร วันไหน |
| `public/form.js`, `public/staff.js` | หน้าเว็บทั้งสองหน้า |
| `public/guide.html`, `public/guide.js` | คู่มือ เป็นทั้งหน้าของตัวเองและหน้าต่างในหน้าเจ้าหน้าที่ |
| `public/dom.js`, `public/lang.js`, `public/en.js` | ส่วนที่ใช้ร่วมกัน การสลับภาษา และข้อความอังกฤษ |
| `public/xlsx.js` | สร้างไฟล์ Excel ในเบราว์เซอร์ |
| `public/icon.svg` | ไอคอนของเว็บ `favicon.ico` (16 และ 32 px) กับ `apple-touch-icon.png` (180 px มุมไม่โค้ง) ทำมาจากไฟล์นี้ ต้องแก้พร้อมกันทั้งสามไฟล์ |
| `public/_headers` | security headers |
| `types/` | รูปร่างของข้อมูล ใช้กับ `npm run check` ไม่ได้อยู่ในเว็บจริง |
| `migrations/` | ฐานข้อมูล เรียงเป็นขั้นตามเลข |
| `test/` | เทสต์อัตโนมัติ demo และ WCA จำลอง |

## API

คำขอทุกแบบยกเว้น `GET` ต้องมาจากเว็บนี้เอง (`Origin`) ไม่อย่างนั้นได้ 403 ข้อผิดพลาดตอบเป็น `{"error": "<code>"}`

| คำขอ | ใครใช้ได้ | ทำอะไร |
|---|---|---|
| `GET /api/competitions` | ทุกคน | งานที่กำลังแข่งและกำลังจะมาถึง จาก WCA |
| `GET /api/competitions/:id` | ทุกคน | ข้อมูลงานเดียว จาก WCA |
| `GET /api/competitions/:id/wcif` | ทุกคน | WCIF แบบสาธารณะ |
| `GET /api/competitions/:id/qr` | ทุกคน | QR ของฟอร์ม เป็น SVG |
| `POST /api/submissions` | ทุกคน | ส่งฟอร์ม |
| `GET /auth/login`, `GET /auth/callback` | ทุกคน | เข้าสู่ระบบด้วย WCA |
| `POST /auth/code` | ทุกคน | เข้าสู่ระบบด้วยรหัสผู้ช่วย |
| `POST /auth/logout` | ทุกคน | ออกจากระบบ |
| `GET /api/staff/me` | คนที่เข้าสู่ระบบ | ชื่อและงานที่ดูแล และต่ออายุสิทธิ์ |
| `GET /api/staff/competitions/:id` | ผู้ดูแลงาน ผู้ช่วย | ข้อมูลที่ส่งมา ผลตรวจ และผู้ช่วยหรือวันเกิด |
| `PUT /api/staff/competitions/:id/checks` | ผู้ดูแลงาน ผู้ช่วย | บันทึกหรือยกเลิกผลตรวจ |
| `GET /api/staff/photos/:id` | ผู้ดูแลงาน ผู้ช่วย | รูป 1 รูป |
| `GET /api/staff/competitions/:id/wcif` | ผู้ดูแลงาน | WCIF แบบไม่เปิดสาธารณะ |
| `GET /api/staff/competitions/:id/people?q=` | ผู้ดูแลงาน | ค้นหาบัญชี WCA |
| `POST /api/staff/competitions/:id/helpers` | ผู้ดูแลงาน | เพิ่มผู้ช่วย |
| `DELETE /api/staff/competitions/:id/helpers/:user` | ผู้ดูแลงาน | ถอนผู้ช่วย |
| `POST /api/staff/competitions/:id/helpers/:user/code` | ผู้ดูแลงาน | สร้างรหัสใหม่ |
| `PUT /api/staff/competitions/:id/birthdates` | ผู้ดูแลงาน | เก็บวันเกิดให้ผู้ช่วยเห็น |
| `POST /api/staff/competitions/:id/deletions` | Delegate | ซ่อนข้อมูลของคนหนึ่ง เพื่อรอลบ |
| `DELETE /api/staff/competitions/:id/deletions/:id` | Delegate | ยกเลิกการลบ |

ผู้ดูแลงานคือ Delegate และผู้จัดของงานนั้น ส่วน Delegate ในตารางนี้คือคนที่ WCA ระบุเป็น Delegate ของงาน ไม่รวม Trainee

## ฐานข้อมูล

| ตาราง | 1 แถวคือ |
|---|---|
| `competitions` | ชื่องานและวันสุดท้าย คัดลอกจาก WCA และดึงใหม่เมื่อเก่ากว่า 1 ชั่วโมง |
| `submissions` | ฟอร์มที่ส่งมา 1 ครั้ง รูปอยู่ใน R2 ที่ `<งาน>/<id>.jpg` |
| `checks` | ผลตรวจล่าสุดของ 1 คน `person_key` เป็น `u<WCA user ID>` หรือ `s<submission ID>` ถ้าไม่อยู่ในรายชื่อ WCA |
| `staff_access` | งานที่คนที่เข้าสู่ระบบดูแล จนกว่าการเข้าสู่ระบบจะหมดเวลา |
| `helpers` | ผู้ช่วยของ 1 งาน คนที่ใช้รหัสมี `user_id` ติดลบ |
| `birthdates` | วันเกิดที่ให้ผู้ช่วยเห็น มีเฉพาะตอนที่งานมีผู้ช่วย |
| `deletions` | การลบที่ Delegate สั่ง เมื่อลบแล้ว `person_key` จะว่าง ที่เหลือเก็บเป็นบันทึก |

```mermaid
erDiagram
  competitions ||--o{ submissions : "competition_id"
  competitions ||--o{ helpers : "competition_id"
  competitions ||--o{ birthdates : "competition_id"
  competitions ||..o{ checks : "competition_id"
  competitions ||--o{ deletions : "competition_id"
  competitions |o..o{ staff_access : "competition_id"
  deletions |o..o{ submissions : "deletion_id"
  checks |o..o{ submissions : "person_key"
  competitions {
    TEXT id PK
    TEXT name
    TEXT end_date
    INTEGER refreshed_at
    INTEGER alerted
  }
  submissions {
    TEXT id PK
    TEXT competition_id FK
    INTEGER wca_user_id "ว่างถ้าหาชื่อไม่เจอ"
    TEXT wca_name
    TEXT doc_name
    TEXT email
    TEXT phone
    TEXT photo_key
    INTEGER submitted_at
    TEXT deletion_id "ว่างถ้าไม่ได้รอลบ"
  }
  checks {
    TEXT competition_id PK
    TEXT person_key PK
    TEXT status "ok หรือ bad"
    INTEGER checked_at
    INTEGER checked_by_id
    TEXT checked_by_name
    TEXT reasons
    TEXT remark "JSON"
  }
  staff_access {
    INTEGER user_id PK
    TEXT competition_id PK
    INTEGER expires_at
    INTEGER delegate "0 หรือ 1"
  }
  helpers {
    TEXT competition_id PK, FK
    INTEGER user_id PK "ติดลบถ้าใช้รหัส"
    TEXT name
    TEXT wca_id
    TEXT added_by_name
    INTEGER added_at
    TEXT code_hash UK
    INTEGER code_expires_at
    INTEGER signed_in_at
  }
  birthdates {
    TEXT competition_id PK, FK
    INTEGER wca_user_id PK
    TEXT birthdate
  }
  deletions {
    TEXT id PK
    TEXT competition_id FK
    TEXT person_key "ว่างเมื่อลบแล้ว"
    INTEGER forms
    INTEGER with_check "0 หรือ 1"
    INTEGER asked_by_id
    TEXT asked_by_name
    INTEGER asked_at
    INTEGER delete_at
  }
```

เส้นทึบคือ foreign key ที่ประกาศไว้ในฐานข้อมูล เส้นประคือความสัมพันธ์ที่มีแต่ในโค้ด ฐานข้อมูลไม่ได้ตรวจให้ `staff_access` มีงานที่ยังไม่อยู่ใน `competitions` ได้ เวลาทั้งหมดเป็นมิลลิวินาที (Unix)

## สิ่งที่ต้องรู้ก่อนแก้

**สิทธิ์**

|  | ไม่ได้เข้าสู่ระบบ | ผู้ช่วยที่ใช้รหัส | ผู้ช่วยที่มีบัญชี WCA | ผู้ดูแลงาน |
|---|---|---|---|---|
| ชื่อและสัญชาติของผู้แข่งใหม่ (WCA เปิดเผยอยู่แล้ว) | ได้ | ได้ | ได้ | ได้ |
| ส่งฟอร์ม และเปิด QR ของงาน | ได้ | ได้ | ได้ | ได้ |
| ดูรูปเอกสาร ชื่อที่กรอก ผลตรวจ และหมายเหตุ | – | ได้ | ได้ | ได้ |
| บันทึกและยกเลิกผลตรวจ | – | ได้ | ได้ | ได้ |
| ดูวันเกิด | – | จากสำเนาใน D1 | จากสำเนาใน D1 | จาก WCA |
| ดูอีเมลและเบอร์โทร และดาวน์โหลด Excel | – | – | – | ได้ |
| ลบข้อมูลรายคน และยกเลิกการลบ | – | – | – | เฉพาะ Delegate |
| เพิ่มและถอนผู้ช่วย และสร้างรหัส | – | – | – | ได้ |
| งานไหน | งานในไทย | งานเดียว | ทุกงานที่ถูกเพิ่มไว้ | ทุกงานที่ดูแลใน WCA |
| ถึงเมื่อไร | สิ้นวันถัดจากวันแข่งวันสุดท้าย (ฟอร์มปิด) | สิ้นวันถัดจากวันแข่งวันสุดท้าย | วันที่ 22 หลังวันแข่งวันสุดท้าย | 45 วันหลังวันแข่งวันแรก (`managed` ใน `src/wca.js`) |

- สิทธิ์ตัดสินจากรายการงานที่ WCA บอกว่าคนนั้นดูแล (`managed_by_me`) อย่าตัดสินจากการขอ WCIF แบบไม่เปิดสาธารณะ เพราะคนที่ไม่มีสิทธิ์จะได้สถานะ 200 พร้อมข้อมูลแบบสาธารณะ
- ระบบเช็กสิทธิ์ผู้ช่วยใหม่ทุกคำขอ การถอนสิทธิ์จึงมีผลทันที
- ข้อความที่กรอกในฟอร์มแต่ยังไม่ส่ง อยู่ใน `sessionStorage` ของแท็บนั้น เพื่อไม่ให้หายเมื่อโหลดหน้าใหม่ ลบเมื่อส่งแล้ว กลับไปเลือกชื่ออื่น หรือปิดแท็บ ถ้าเก่ากว่า 30 นาทีจะไม่เติมให้ และลบเมื่อเปิดฟอร์มครั้งถัดไป ไม่เก็บรูปไว้ที่นี่ และประกาศความเป็นส่วนตัวบอกเรื่องนี้ไว้ด้วย
- WCA token ของเจ้าหน้าที่อยู่ในคุกกี้ที่เข้ารหัสในเบราว์เซอร์ของเขาเท่านั้น ไม่เคยอยู่ในฐานข้อมูล

**ข้อมูลที่ผู้แข่งส่ง**
- ใครจะเลือกชื่อไหนก็ได้ การส่งซ้ำจึงเพิ่มเป็นอีกครั้ง ไม่แทนของเดิม เจ้าหน้าที่เห็นทุกครั้ง
- รับเฉพาะงานในประเทศที่ตั้งไว้ที่ `COUNTRY` ใน `wrangler.jsonc` (`public/form.js` ตรวจด้วย) ไม่อย่างนั้นใครก็ส่งรูปของงานทั่วโลกมาจนพื้นที่ฟรีเต็มได้
- ฟอร์มปิดสิ้นวันถัดจากวันแข่งวันสุดท้าย

**ผลตรวจ**

```mermaid
flowchart TD
  unsent["ยังไม่ส่ง"]
  wait["รอตรวจ"]
  nodoc["รอเอกสาร<br>bad + nodoc"]
  bad["ต้องแก้ข้อมูล<br>bad"]
  ok["ตรวจแล้ว<br>ok"]
  unsent -->|"ส่งฟอร์ม"| wait
  unsent -->|"ไม่มีเอกสารมา"| nodoc
  wait -->|"ไม่ตรง"| bad
  wait -->|"ตรงกัน"| ok
  nodoc -->|"ส่งเอกสาร"| wait
  bad -->|"ส่งเอกสารใหม่"| wait
  bad -->|"แก้ใน WCA แล้ว"| ok
  classDef wait fill:#ffd91a,stroke:#14182b,color:#14182b
  classDef bad fill:#b3261e,stroke:#b3261e,color:#ffffff
  classDef ok fill:#d6e2fb,stroke:#0b318c,color:#0b318c
  classDef plain fill:#e9ebf1,stroke:#8d93a8,color:#14182b
  class wait wait
  class bad bad
  class ok ok
  class unsent,nodoc plain
```

- บรรทัดที่สองในกล่องคือค่าในตาราง `checks` "รอเอกสาร" ไม่ใช่สถานะของตัวเอง แต่คือ `bad` ที่มีเหตุผล `nodoc` ส่วน "ยังไม่ส่ง" และ "รอตรวจ" คิดจากฟอร์มที่ส่ง
- `bad` จะกลับเป็น "รอตรวจ" เมื่อส่งเอกสารใหม่ ส่วน "ตรวจแล้ว" ไม่เปลี่ยน
- ตรวจจากเอกสารตัวจริงได้แม้ยังไม่ส่งฟอร์ม "ยังไม่ส่ง" และ "รอเอกสาร" จึงเปลี่ยนเป็น "ตรวจแล้ว" หรือ "ต้องแก้ข้อมูล" ได้เลย "ยกเลิกผลตรวจ" พากลับไป "รอตรวจ" หรือ "ยังไม่ส่ง"
- ผลใหม่แทนผลเดิมรวมถึงหมายเหตุ ไม่มีประวัติ

**ลบข้อมูลรายคน**

```mermaid
flowchart LR
  ask["Delegate สั่งลบ"] --> hidden["ซ่อนจากทุกคน<br>อย่างน้อย 24 ชั่วโมง"]
  hidden -->|"Delegate ยกเลิก"| back["กลับเหมือนเดิม"]
  hidden -->|"ตี 1"| gone["ลบถาวร"]
  classDef hold fill:#ffd91a,stroke:#14182b,color:#14182b
  classDef red fill:#b3261e,stroke:#b3261e,color:#ffffff
  class hidden hold
  class gone red
```

- เซิร์ฟเวอร์ถามรายชื่อ Delegate จาก WCA ใหม่ทุกครั้งที่สั่งลบ (`delegateIds` ใน `src/wca.js`) เพราะการเข้าสู่ระบบอาจผ่านมาแล้ว 2 ชั่วโมง ถ้า WCA ไม่ตอบ จะไม่ลบอะไร ส่วนการยกเลิกไม่ต้องใช้ WCA
- การซ่อนทำใน query ถ้าเพิ่ม query ที่แสดงข้อมูลจาก `submissions` ต้องมี `deletion_id IS NULL` และ query จาก `checks` ต้องตัดสิ่งที่ `HIDDEN` ใน `src/staff.js` หาเจอออก
- ผลตรวจที่บันทึกหลังจากสั่งลบถือเป็นผลใหม่ จึงแสดงตามปกติและไม่ถูกลบ
- ฟอร์มที่ส่งมาทีหลังก็ไม่ถูกลบไปด้วย
- วันเกิดและข้อความหมายเหตุถูกลบไปด้วยเสมอ ส่วนผลตรวจถูกลบเมื่อ Delegate เลือก หรือเมื่อคนนั้นไม่อยู่ในรายชื่อ WCA

**ผู้ช่วย**

```mermaid
sequenceDiagram
  participant M as เบราว์เซอร์ของผู้ดูแลงาน
  participant W as Worker
  participant A as WCA
  participant D as D1
  participant H as เบราว์เซอร์ของผู้ช่วย
  Note over M: เปิดหน้าตรวจ
  M->>W: GET …/wcif
  W->>A: ขอ WCIF ด้วย token ของผู้ดูแล
  A-->>M: รายชื่อพร้อมวันเกิด (Worker ส่งต่อโดยไม่อ่าน)
  M->>W: PUT …/birthdates เฉพาะผู้แข่งใหม่
  W->>D: แทนสำเนาเดิม ถ้างานมีผู้ช่วย
  Note over H: ทุก 20 วินาที
  H->>W: GET …/competitions/:id
  W->>D: อ่านสำเนา
  D-->>H: วันเกิด (ผ่าน Worker)
```

- รหัสใช้ได้ครั้งเดียว ภายใน 24 ชั่วโมง ในลิงก์ รหัสอยู่หลัง `#` จึงไม่ไปอยู่ใน log ของเซิร์ฟเวอร์ และถูกใช้เมื่อผู้ช่วยกดปุ่มเท่านั้น การแสดงตัวอย่างลิงก์ในแอปแชตจึงไม่ทำให้รหัสถูกใช้ไป
- WCA ให้วันเกิดเฉพาะผู้ดูแลงาน เมื่อผู้ดูแลเปิดหน้านี้หรือเพิ่มผู้ช่วย เบราว์เซอร์ของเขาจะบันทึกสำเนาไว้ให้ผู้ช่วย การรีเฟรชทุก 20 วินาทีไม่ได้ดึงวันเกิดใหม่ คนที่สมัครทีหลังจึงไม่มีวันเกิดให้ผู้ช่วยเห็น จนกว่าผู้ดูแลจะเปิดหน้านี้อีกครั้ง

**การแจ้งเตือน**
- `DISCORD_WEBHOOK` ไม่ใส่ก็ได้ ถ้าไม่มีจะไม่ส่งข้อความ
- ส่งเมื่องานหนึ่งมีฟอร์มครบ 200, 500, 900 และ `MAX_PER_COMPETITION` ใบ ขั้นละ 1 ครั้ง และทุกครั้งที่ Delegate สั่งลบ `competitions.alerted` เก็บขั้นล่าสุดที่แจ้งแล้ว
- ข้อความไม่มีข้อมูลของผู้แข่ง การใช้งานเว็บไม่ต้องรอ Discord และไม่ล้มเหลวตาม
- แถบบนหน้าเจ้าหน้าที่คำนวณในเบราว์เซอร์ (`drawFlood` ใน `public/staff.js`) ขึ้นเมื่อฟอร์มเกิน 50 ใบ และเกิน 3 เท่าของจำนวนผู้แข่งใหม่

**ข้อจำกัด**
- คำตอบขนาดใหญ่จาก WCA ส่งต่อให้เบราว์เซอร์โดยไม่อ่าน เพราะการอ่านอาจใช้ CPU เกิน 10 ms ต่อคำขอของแผนฟรี

**หน้าเว็บ**

หน้าจอทั้งหมดของฟอร์มอยู่ใน `index.html` และของเจ้าหน้าที่อยู่ใน `staff.html` สคริปต์แสดงทีละหน้าจอ บรรทัดล่างในกล่องคือ `id` หรือ class ในโค้ด

ฟอร์มผู้แข่ง:

```mermaid
flowchart TD
  home["เลือกงาน<br>home"]
  closed["ปิดรับแล้ว<br>closed"]
  s1["ขั้น 1: เลือกชื่อ<br>step1"]
  shoot["ขั้น 2: ถ่ายรูป<br>step2, shoot"]
  look["ขั้น 2: ดูว่าอ่านออก<br>step2, look"]
  s3["ขั้น 3: ตรวจแล้วส่ง<br>step3"]
  done["ส่งแล้ว<br>done"]
  qr(["สแกน QR ของงาน"]) --> s1
  home -->|"เลือกงาน"| s1
  qr -.->|"หมดเวลา"| closed
  s1 -->|"เลือกชื่อ หรือไม่พบชื่อ"| shoot
  shoot -->|"ได้รูปแล้ว"| look
  look -->|"ใช้รูปนี้"| s3
  s3 -->|"ส่งสำเร็จ"| done
  done -->|"กรอกให้อีกคน"| s1
```

- การย้อนกลับไม่ได้วาดไว้: ขั้นที่ 3 กลับไปขั้นที่ 2 ขั้นที่ 2 กลับไปขั้นที่ 1 และหน้าอื่นมีลิงก์ไปเลือกงาน
- ลิงก์ของงานที่ไม่มีอยู่ ถูกยกเลิก หรือไม่ได้อยู่ในไทย จะไม่เปิดขั้นที่ 1: งานที่ถูกยกเลิกไป `closed` ที่เหลือไป `home`
- ถ้าโหลดหน้าใหม่ระหว่างขั้นที่ 2 หรือ 3 จะกลับมาที่ถ่ายรูป พร้อมข้อความที่กรอกไว้

หน้าเจ้าหน้าที่:

```mermaid
flowchart TD
  login["เข้าสู่ระบบ<br>login"]
  list["รายชื่อ<br>desk"]
  person["ผู้แข่ง 1 คน<br>panel"]
  draft["ข้อที่ไม่ตรง และหมายเหตุ<br>draft"]
  qr["QR ของงาน<br>qr"]
  main["ผู้ช่วยตรวจ<br>helpers-main"]
  add["เพิ่มผู้ช่วย<br>helpers-add"]
  code["รหัสของผู้ช่วย<br>helpers-code"]
  ask["เลือกสิ่งที่จะลบ<br>erase-ask"]
  sure["พิมพ์ชื่อยืนยัน<br>erase-sure"]
  login -->|"WCA หรือรหัส"| list
  list --> person
  person -->|"ไม่ตรง ไม่มีเอกสาร หมายเหตุ"| draft
  person -->|"Delegate"| ask
  ask --> sure
  sure -->|"รอลบ"| list
  list --> qr
  list -->|"ผู้ดูแลงาน"| main
  main --> add
  add -->|"ไม่มีบัญชี"| code
  main -->|"สร้างรหัสใหม่"| code
```

- การย้อนกลับไม่ได้วาดไว้: ทุกหน้าจอปิดกลับไปหน้าจอก่อนหน้า ยกเว้น `helpers-code` ที่กลับไป `helpers-main` เสมอ
- จอกว้างแสดงรายชื่อและผู้แข่งคู่กัน บนมือถือผู้แข่งทับรายชื่อ และบันทึกผลแล้วจะกลับไปที่รายชื่อเอง
- คู่มือ (`guide`) เปิดทับได้จากหน้าเข้าสู่ระบบ เมนูบัญชี และหน้าผู้แข่ง
- เมื่อการเข้าสู่ระบบหมดเวลาหรือสิทธิ์ถูกถอน ทุกหน้าจอกลับไป `login`

กติกาของทุกหน้า:

- security headers ไม่ยอมให้มี script หรือ style ในหน้า และไม่ยอมรูปแบบ `data:` ไอคอนต้องเป็นไฟล์แยก เช่น `user.svg`
- ปุ่มย้อนกลับของโทรศัพท์ปิดทีละอย่างเหมือนแถบด้านบน (`followBack` ใน `public/dom.js`) ถ้าเพิ่มขั้นหรือหน้าต่างใหม่ ต้องนับใน `depth` ของหน้านั้นด้วย และเพิ่มในผังด้านบน
- หน้าเจ้าหน้าที่รีเฟรชทุก 20 วินาที ข้อความที่กำลังพิมพ์ต้องไม่หาย

## งานที่ทำบ่อย

### ข้อมูลที่เซิร์ฟเวอร์กับหน้าเว็บใช้ร่วมกัน

`types/data.d.ts` บอกว่าคำตอบของ API คำขอ และแถวในฐานข้อมูลมีอะไรบ้าง รวมถึงข้อมูลที่อ่านจาก WCA เมื่อเพิ่มหรือเปลี่ยนชื่อ field ให้แก้ที่นี่ก่อน แล้ว `npm run check` จะบอกทุกจุดที่ยังไม่ตรงกัน

- ไฟล์ยังเป็น JavaScript โดยเขียน type ไว้ในคอมเมนต์ เช่น `/** @param {Submission} s */` และไม่มีขั้นตอน build
- ฟังก์ชันใหม่ต้องบอก type ของสิ่งที่รับเข้ามา ไม่อย่างนั้นการตรวจจะไม่ผ่าน
- ตัวตรวจไม่รู้จักชื่อคอลัมน์ในคำสั่ง SQL และไม่รู้ว่า WCA ยังตอบแบบเดิมไหม ต้องดูจากเทสต์และเว็บจริง
- ในหน้าเว็บ ตัวตรวจไม่บอกว่าค่าไหนอาจว่าง หรือปุ่มและช่องกรอกมีอยู่จริงไหม เทสต์หน้าเว็บเป็นตัวตรวจเรื่องนี้

### แก้ข้อความ

1. เขียนภาษาไทยในหน้าเว็บหรือ script
2. เพิ่มภาษาอังกฤษใน `public/en.js` โดยใช้ข้อความไทยเป็น key และลบ key ที่ไม่ใช้แล้ว
3. แก้ `TRANSLATIONS.md` ซึ่งเป็นตารางสำหรับตรวจคำแปล

`npm test` จะไม่ผ่านถ้ามีข้อความที่ไม่มีภาษาอังกฤษ หรือมี key ที่ไม่ได้ใช้ ป้าย QR และหน้าสุดท้ายของฟอร์มแสดงสองภาษาเสมอ

### คู่มือในเว็บ

`public/guide.html` มีเนื้อหาของคู่มือทั้งสองฉบับ คือส่วน `data-for="checker"` และ `data-for="manager"` แก้แบบเดียวกับข้อความอื่น (ดูด้านบน) ไม่มีสำเนาที่อื่น

- เขียนชื่อปุ่มใน “ ” ให้ตรงกับหน้าเว็บทุกตัวอักษร `npm test` จะไม่ผ่านถ้าไม่มีปุ่มชื่อนั้น
- ถ้าเปลี่ยนวิธีตรวจหรือระยะเวลาเก็บข้อมูล ต้องแก้คู่มือด้วย

### แก้ฐานข้อมูล

แก้ผังใน[ฐานข้อมูล](#ฐานข้อมูล)ด้วยเมื่อเพิ่มตารางหรือคอลัมน์

เพิ่มไฟล์เลขถัดไปใน `migrations/` อย่าแก้ไฟล์ที่ deploy แล้ว `npm run deploy` ใช้ไฟล์ใหม่ก่อนอัปโหลดโค้ด โค้ดเก่าจึงต้องทำงานกับตารางใหม่ช่วงสั้น ๆ ให้เพิ่มคอลัมน์ที่มีค่าเริ่มต้น และอย่าเปลี่ยนชื่อหรือลบสิ่งที่โค้ดบนเว็บจริงยังใช้อยู่

### เก็บข้อมูลส่วนตัวเพิ่ม

ถ้าจะเก็บข้อมูลใหม่เกี่ยวกับคน ต้องแก้ทั้งหมดนี้พร้อมกัน

1. `src/cleanup.js` ให้ลบตรงเวลา
2. `test/deletion.test.js`
3. `public/privacy.html` และภาษาอังกฤษของหน้านี้
4. ตารางใน[คู่มือผู้ดูแลระบบ](operations.th.md#เก็บอะไร-นานแค่ไหน)
5. หัวข้อ "ระบบลบอะไร เมื่อไร" ใน `public/guide.html`
6. `deleteAsked` ใน `src/cleanup.js` เพื่อให้ลบเมื่อ Delegate สั่งลบข้อมูลของคนนั้น

### แก้เอกสารชุดนี้

ทุกฉบับมีภาษาไทย (`.th.md`) และอังกฤษ (`.md`) ต้องแก้ทั้งคู่ ส่วนคู่มือคนตรวจและคู่มือผู้จัดอยู่[ในเว็บ](#คู่มือในเว็บ) ผังเขียนด้วย Mermaid ซึ่ง GitHub วาดให้ ต้องแก้ข้อความในผังทั้งสองไฟล์ ถ้าจะใส่ภาพหน้าจอ ให้ถ่ายจาก `npm run demo` เท่านั้น ห้ามถ่ายจากเว็บจริง

## เทสต์

ทำครั้งเดียวในแต่ละเครื่อง และทำอีกครั้งหลังอัปเดต Playwright

```
npx playwright install chromium webkit
```

`npm test` รัน Worker ตัวจริงในเครื่องกับข้อมูลสมมติ ใช้ port ของตัวเอง จึงเปิด demo ค้างไว้ได้

| คำสั่ง | ไฟล์ | ตรวจอะไร |
|---|---|---|
| `npm run check` | `src/`, `public/` | ชื่อ field และฟังก์ชัน ด้วย TypeScript ใช้เวลาไม่กี่วินาที |
| `npm run test:server` | `test/app.test.js` | API สิทธิ์ รหัส คำแปล ไฟล์ Excel และงานประจำคืน |
| | `test/deletion.test.js` | ลบอะไรวันไหน |
| `npm run test:pages` | `test/pages/form.spec.js` | ฟอร์มผู้แข่ง ตั้งแต่เลือกชื่อจนส่ง |
| | `test/pages/staff.spec.js` | หน้าเจ้าหน้าที่ ทั้งผลตรวจ ผู้ช่วย การลบ และการรีเฟรชทุก 20 วินาที |
| | `test/pages/looks.spec.js` | ทุกหน้าจอทั้งไทยและอังกฤษ โหมดสว่างและมืด ไม่มีอะไรล้นจอกว้าง 320 px ไม่มีข้อความที่ยังไม่แปล และสีตัวอักษรอ่านออก |

`test/data-deletion.md` และ `test/dark-mode.md` เป็นรายการกรณีทดสอบพร้อมผล

เทสต์หน้าเว็บใช้ Chromium และ WebKit ในขนาดจอของ Android, iPhone และคอมพิวเตอร์ และจะไม่ผ่านถ้ามี error ในหน้าเว็บ รวมถึงเมื่อ security header บล็อกอะไรไว้

- รันข้อเดียว: `npm run test:pages -- staff -g "undone" --project=iphone`
- เมื่อมีข้อที่ไม่ผ่าน ผลจะบอกชื่อไฟล์ `trace.zip` ใช้ `npx playwright show-trace <ไฟล์>` ดูได้ทุกขั้น
- ถ้าเพิ่มหน้าจอใหม่ ให้เพิ่มใน `looks.spec.js` ด้วย
- `test.fail()` หมายถึงบั๊กที่รู้แล้ว เมื่อแก้บั๊กแล้วเทสต์ข้อนั้นจะไม่ผ่านจนกว่าจะลบเครื่องหมายนี้

สิ่งที่ยังต้องลองบนโทรศัพท์จริงคือการถ่ายรูปด้วยกล้อง และ Safari บน iPhone เพราะ WebKit ในเทสต์ใกล้เคียงแต่ไม่เหมือนทั้งหมด
