const env = process.env;
/** Ngày giờ nghiệp vụ (hạn trả đồ, báo cáo ngày) luôn tính theo giờ Việt Nam, bất kể máy chủ đặt ở đâu. */
if (!env.TZ || env.VERCEL) env.TZ = 'Asia/Ho_Chi_Minh';

/**
 * Bản DEMO trên một địa chỉ duy nhất (ví dụ ten-app.vercel.app, nơi không có subdomain riêng cho từng shop):
 * shop nằm ở đường dẫn /s/<shop>. Trên Vercel tự bật khi chưa khai báo BASE_DOMAIN. Có BASE_DOMAIN thì chạy như bản thật.
 */
const demoSite = env.DEMO_SITE === '1' || (!!env.VERCEL && !env.BASE_DOMAIN);
const production = env.NODE_ENV === 'production' && !demoSite;
export const config = {
  production,
  singleHost: demoSite,
  /** Tên miền gốc, ví dụ tenmiencuatoi.com. Khi chạy local là "localhost" để dùng được <shop>.localhost. */
  baseDomain: (env.BASE_DOMAIN || 'localhost').toLowerCase(),
  adminSubdomain: (env.ADMIN_SUBDOMAIN || 'admin').toLowerCase(),
  https: env.PUBLIC_SCHEME ? env.PUBLIC_SCHEME === 'https' : production || !!env.VERCEL,
  databaseUrl: env.DATABASE_URL || '',
  localDataDir: env.LOCAL_DATA_DIR || (env.VERCEL ? 'memory://' : '.data/pg'),
  /** Chỉ bật khi app đứng sau reverse proxy của chính bạn, vì header này trình duyệt cũng tự gửi được. */
  trustProxy: env.TRUST_PROXY === '1' || !!env.VERCEL,
  port: Number(env.PORT || 8080),
  /** Shop mẫu và nút điền nhanh tài khoản demo. Không bao giờ bật ở production. */
  demo: demoSite || (!production && env.DEMO !== '0'),
};
if (production && !config.databaseUrl) throw new Error('Thiếu DATABASE_URL. Bản chạy thật cần PostgreSQL.');
if (production && !env.BASE_DOMAIN) throw new Error('Thiếu BASE_DOMAIN, ví dụ BASE_DOMAIN=tenmiencuatoi.com.');

export const SESSION_IDLE_MS = Number(env.SESSION_IDLE_MINUTES || 720) * 60_000;
export const SESSION_MAX_MS = Number(env.SESSION_MAX_HOURS || 168) * 3_600_000;
