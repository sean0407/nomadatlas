// 從向量圖磚（MVT，protobuf 格式）拿掉用不到的圖層。圖層是最外層的第 3 欄，圖層名稱是它的第 1 欄，其餘位元組原樣保留。

function varint(b: Uint8Array, at: number): [number, number] {
  let value = 0;
  let shift = 1;
  for (let i = at; i < b.length; i++) {
    value += (b[i]! & 0x7f) * shift;
    if (b[i]! < 0x80) return [value, i + 1];
    shift *= 128;
  }
  throw new Error("圖磚格式不對");
}

/** 逐一走過最外層的欄位：[欄位編號, 整欄開始, 內容開始, 結束] */
function* fields(b: Uint8Array): Generator<[number, number, number, number]> {
  let at = 0;
  while (at < b.length) {
    const start = at;
    const [tag, afterTag] = varint(b, at);
    const wire = tag & 7;
    if (wire === 2) {
      const [len, body] = varint(b, afterTag);
      at = body + len;
      if (at > b.length) throw new Error("圖磚格式不對");
      yield [tag >> 3, start, body, at];
    } else if (wire === 0) {
      at = varint(b, afterTag)[1];
      yield [tag >> 3, start, afterTag, at];
    } else throw new Error("圖磚格式不對");
  }
}

export function layerName(layer: Uint8Array): string {
  for (const [field, , body, end] of fields(layer)) if (field === 1) return new TextDecoder().decode(layer.subarray(body, end));
  return "";
}

export function keepLayers(tile: Uint8Array, keep: ReadonlySet<string>): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const [field, start, body, end] of fields(tile)) {
    if (field !== 3 || keep.has(layerName(tile.subarray(body, end)))) parts.push(tile.subarray(start, end));
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
