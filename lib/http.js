'use strict';
// API 공통 처리: POST만 허용, JSON 파싱, 오류를 상태코드와 한국어 메시지로 변환

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function handler(fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'POST 요청만 허용됩니다.' });
      return;
    }
    try {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body || '{}');
      const out = await fn(body || {}, req);
      res.status(200).json(out);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof SyntaxError ? 400 : 500;
      if (status === 500) console.error(e);
      res.status(status).json({ error: status === 500 ? '서버 오류가 발생했습니다.' : e.message });
    }
  };
}

module.exports = { HttpError, handler };
