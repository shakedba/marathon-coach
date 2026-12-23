/**
 * Browser only: turns a photo or screenshot into a JPEG small enough to send (long side at most `maxSide` px),
 * as base64 without the data: prefix. Garmin screenshots stay readable at 2000 px.
 */
export async function shrinkImage(file: Blob, maxSide: number, quality: number): Promise<{ mediaType: "image/jpeg"; data: string }> {
  const bmp = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    if (!blob) throw new Error("encode failed");
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
    return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
  } finally {
    bmp.close();
  }
}
