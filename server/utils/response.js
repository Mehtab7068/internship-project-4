export function success(res, data = {}, meta = {}, status = 200) {
  return res.status(status).json({ success: true, data, meta });
}

export function errorResponse(res, status, code, message, details = []) {
  return res.status(status).json({ success: false, error: { code, message, details } });
}
