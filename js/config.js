// ================================================================
//  ตั้งค่าระบบ — แก้ไฟล์นี้ไฟล์เดียวก่อนนำขึ้น GitHub Pages
// ================================================================

// 1) วาง firebaseConfig จาก Firebase Console > Project settings > Your apps (Web)
//    ถ้ายังเว้นว่างไว้ ระบบจะทำงานใน "โหมดทดลอง" (เก็บข้อมูลในเบราว์เซอร์เครื่องนี้เท่านั้น)
export const firebaseConfig = {
  apiKey: "AIzaSyC8zuEW1qnfeOvUrUdGiCvdMg-uosBfQK4",
  authDomain: "certificate-school.firebaseapp.com",
  projectId: "certificate-school",
  storageBucket: "certificate-school.firebasestorage.app",
  messagingSenderId: "320231892617",
  appId: "1:320231892617:web:c2ba4b43230e7b11950858"
};

// 2) ชื่อโรงเรียนเริ่มต้น (ใช้ครั้งแรก หลังจากนั้นระบบจำค่าล่าสุดเอง)
export const DEFAULT_SCHOOL = "โรงเรียนคลองหาดพิทยาคม";
export const DEFAULT_SIGNER = { name: "นายอภิรัฐร์ รอดเกิด", title: "ผู้อำนวยการโรงเรียนคลองหาดพิทยาคม" };

// 3) ลิงก์ Google Sheet ตัวอย่าง (ไม่บังคับ)
//    สร้างชีตที่มีหัวคอลัมน์ คำนำหน้า | ชื่อ | นามสกุล | ชั้น/ห้อง | รายการแข่งขัน | รางวัล
//    ตั้งแชร์เป็น "ทุกคนที่มีลิงก์ - ผู้มีสิทธิ์อ่าน" แล้ววางลิงก์ที่นี่ ปุ่ม "ทำสำเนา Google Sheet ตัวอย่าง" จะขึ้นให้เอง
export const SAMPLE_SHEET_URL = "";
