// The country that this site is for. The server and the pages both read this
// file, and anyone can open it: secrets do not belong here.

/** Two letters, as WCA writes it. Only this country's competitions are accepted. @type {string} */
export const COUNTRY = "TH";

/** A name from the IANA list, such as "Europe/Berlin". It knows about summer time. @type {string} */
export const TIME_ZONE = "Asia/Bangkok";

/**
 * When the nightly job runs, in UTC: 18 is 01:00 in Thailand. Cloudflare cannot
 * read it here, so the cron in wrangler.jsonc must say the same hour.
 */
export const NIGHTLY_UTC_HOUR = 18;

/**
 * The language that the pages have beside English: a code such as "de", with the
 * texts in lang/de.js. With null they are in English only. theme.js cannot read
 * it here, so it must say the same.
 * @type {string | null}
 */
export const LANGUAGE = "th";

/** Where people write to about their data: the address in the privacy notice. */
export const EMAIL = "tchaikraveephand@worldcubeassociation.org";

/** The language of the messages in Discord. @type {"th" | "en"} */
export const ALERT_LANGUAGE = "th";

/** The lines above the QR code on the poster, all of them always. The first is the largest. */
export const POSTER = [
  { lang: "th", text: "แข่งครั้งแรก? สแกนเพื่อยืนยันตัวตน" },
  { lang: "en", text: "First-time competitor? Scan to verify your identity" },
];

/**
 * The guide for first-time competitors, on the last page of the form. Each
 * language can have its own: a "video", a "pdf" or a "page". Those who read a
 * language that is not here get the English one, so that one has to stay.
 * @type {{ en: Guide } & Partial<Record<string, Guide>>}
 */
export const TUTORIAL = {
  // ThailandCube's video. From January 2, 2027 the thumbs go on the small
  // sensors of the timer (Regulation A4b), which it does not show yet.
  th: { kind: "video", url: "https://www.youtube.com/watch?v=ERhdaOUVv0c" },
  // WCA's own.
  en: { kind: "pdf", url: "https://documents.worldcubeassociation.org/edudoc/competitor-tutorial/tutorial.pdf" },
};

/**
 * What the pages say differently in each country, by the data-text of an element:
 * in English, and in the language above.
 * @type {Record<string, Both>}
 */
export const TEXTS = {
  // Who is responsible for the data, in the privacy notice.
  owner: {
    th: "ธนัย ชัยกระวีพันธ์ (Tanai Chaikraveephand)",
    en: "Tanai Chaikraveephand",
  },
  // The legal basis for using the data.
  law: {
    th: "ใช้ฐานประโยชน์โดยชอบด้วยกฎหมาย มาตรา 24(5) พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล",
    en: "The legal basis is legitimate interest, section 24(5) of Thailand's Personal Data Protection Act.",
  },
  // Where Cloudflare keeps the data: the region of the D1 database and the R2 bucket.
  storage: {
    th: "ข้อมูลเก็บกับ Cloudflare ในภูมิภาคเอเชียแปซิฟิก ซึ่งอาจอยู่นอกประเทศไทย",
    en: "The data is stored with Cloudflare in the Asia-Pacific region, which may be outside Thailand.",
  },
  // What people may ask for, and the authority that takes complaints.
  rights: {
    th: "ขอดู ขอสำเนา ขอโอนย้าย แก้ไข ลบ ระงับ หรือคัดค้านการใช้ข้อมูลได้ทางอีเมลด้านบน และร้องเรียนต่อคณะกรรมการคุ้มครองข้อมูลส่วนบุคคลได้",
    en: "You can ask to see, copy, transfer, correct or delete your data, or to restrict or object to its use, by writing to the email address above. You can also complain to the Personal Data Protection Committee.",
  },
  // The documents that the form asks for.
  documents: {
    th: "ใช้บัตรประชาชน หนังสือเดินทาง หรือเอกสารอื่นที่มีข้อมูลเป็นภาษาอังกฤษ ถ้าไม่มีจริง ๆ ใช้สูติบัตรได้",
    en: "Use an ID card, a passport or another document with your details in English. If you have none, a birth certificate is fine.",
  },
  // What may be covered in the photo.
  cover: {
    th: "ปิดเลขบัตรประชาชนได้ และถ้าบัตรมีศาสนาให้ปิดไว้ด้วย",
    en: "You may cover the ID number. If the card shows a religion, cover that too.",
  },
  // The same two, in the guide for the staff.
  checkerDocuments: {
    th: "บัตรประชาชน หนังสือเดินทาง หรือเอกสารอื่นที่มีข้อมูลเป็นภาษาอังกฤษ ถ้าไม่มีจริง ๆ ใช้สูติบัตร และให้ผู้แข่งหรือผู้ปกครองยืนยันตัวสะกดภาษาอังกฤษ",
    en: "An ID card, a passport or another document with the details in English. If there is none, a birth certificate, and the competitor or a parent confirms the English spelling.",
  },
  checkerCover: {
    th: "ผู้แข่งปิดเลขบัตรและศาสนาในรูปได้ ไม่ต้องขอให้ถ่ายใหม่",
    en: "Competitors may cover their ID number and religion in the photo. Do not ask for a new photo because of that.",
  },
};
