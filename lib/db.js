'use strict';
const admin = require('firebase-admin');

// 서비스 계정 키는 환경변수로만 받는다 (코드/저장소에 넣지 않음)
function getDb() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    const url = process.env.FIREBASE_DATABASE_URL;
    if (!raw || !url) throw new Error('FIREBASE_SERVICE_ACCOUNT / FIREBASE_DATABASE_URL 환경변수가 없습니다.');
    const sa = JSON.parse(raw);
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
    admin.initializeApp({ credential: admin.credential.cert(sa), databaseURL: url });
  }
  return admin.database();
}

module.exports = { getDb };
