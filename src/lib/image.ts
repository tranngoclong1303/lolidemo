/** Thu nhỏ ảnh trước khi gửi lên để danh sách tải nhanh. Logo dùng PNG để giữ nền trong suốt. */
export async function shrinkImage(file: File, max = 480, type: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL(type, 0.65);
  } finally { URL.revokeObjectURL(url); }
}
