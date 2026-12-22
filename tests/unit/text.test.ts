import { describe, expect, it } from "vitest";
import { nickname, shortText } from "@/spots/text";

describe("短文字", () => {
  it("清掉隱形字元與多餘空白，長度以字計算", () => {
    expect(shortText("  二樓\u202e靠窗\u200b  很安靜\n", 60)).toBe("二樓 靠窗 很安靜");
    expect(shortText("字".repeat(60), 60)).toHaveLength(60);
    expect(shortText("字".repeat(61), 60)).toBeNull();
    expect(shortText("👩‍💻".repeat(10), 60)).not.toBeNull();
  });
  it.each(["https://x.example", "來 www.fake.example", "fake-shop.com 很棒", "ｆａｋｅ．ｃｏｍ", "寫信 a@b.example", "電話 0912-345-678", "０９１２３４５６７８", "", "   ", 5, null])("不收：%s", (x) => {
    expect(shortText(x, 60)).toBeNull();
  });
  it("HTML 當成普通文字留著，由畫面跳脫", () => {
    expect(shortText("<b>二樓</b>", 60)).toBe("<b>二樓</b>");
  });
});

describe("暱稱", () => {
  it("大小寫、全形、空格不同仍視為同一個暱稱", () => {
    expect(nickname("Fake Bean")!.key).toBe(nickname("ＦＡＫＥ_bean")!.key);
    expect(nickname("咖啡小虛構")).toEqual({ name: "咖啡小虛構", key: "咖啡小虛構" });
  });
  it.each(["<script>", "a".repeat(21), "-abc", "abc_", "a@b", "🙂", "", "a/b"])("不收：%s", (x) => expect(nickname(x)).toBeNull());
});
