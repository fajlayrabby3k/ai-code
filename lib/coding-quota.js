export async function reserveCodingRequest(db, user, now) {
  if (user.role === 'admin') return {allowed: true, cleanupBefore: null};

  const day = Math.floor(now / 86400);
  const slot = await db(`INSERT INTO ai_usage (day,user_id,requests)
    SELECT ?,?,1 WHERE (
      SELECT COALESCE(SUM(usage.requests),0)
      FROM ai_usage AS usage JOIN users ON users.id=usage.user_id
      WHERE usage.day=? AND users.role='user'
    )<60
    ON CONFLICT(day,user_id) DO UPDATE SET requests=requests+1 WHERE requests<12
    RETURNING requests`, day, user.id, day).first();
  return {allowed: Boolean(slot), cleanupBefore: slot?.requests === 1 ? day - 7 : null};
}
