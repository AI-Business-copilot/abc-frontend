import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";

interface BarcodeSvgProps {
  value: string;
  format?: "CODE128" | "EAN13";
  width?: number;
  height?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
  margin?: number;
  textMargin?: number;
}

export interface RenderBarcodeSvgOptions {
  value: string;
  format?: "CODE128" | "EAN13";
  width?: number;
  height?: number;
  fontSize?: number;
  displayValue?: boolean;
  margin?: number;
  textMargin?: number;
}

/**
 * Renders a crisp barcode into an existing SVG element, preferring EAN-13 for
 * 12/13-digit retail codes and falling back to CODE128 otherwise.
 */
export function renderBarcodeToSvg(
  svg: SVGSVGElement,
  {
    value,
    format,
    width = 1.3,
    height = 30,
    fontSize = 10,
    displayValue = true,
    margin = 2,
    textMargin = 1,
  }: RenderBarcodeSvgOptions,
) {
  const cleanVal = String(value).trim();
  if (!cleanVal) return;

  // Tự động nhận diện định dạng tối ưu:
  // Nếu là 12 hoặc 13 số -> ưu tiên chuẩn EAN13 bán lẻ hàng hóa
  // Nếu có chữ hoặc định dạng SKU nội bộ -> dùng chuẩn CODE128
  const actualFormat = format || (/^\d{12,13}$/.test(cleanVal) ? "EAN13" : "CODE128");

  const targetDoc = svg.ownerDocument;
  const baseOptions = {
    width,
    height,
    displayValue,
    fontSize,
    textMargin,
    margin,
    font: "monospace",
    fontOptions: "bold",
    lineColor: "#000000",
    background: "#ffffff",
    ...(targetDoc ? { xmlDocument: targetDoc } : {}),
  };

  try {
    JsBarcode(svg, cleanVal, {
      ...baseOptions,
      format: actualFormat,
    });
  } catch {
    // Fallback về CODE128 nếu có lỗi check digit EAN13
    try {
      JsBarcode(svg, cleanVal, {
        ...baseOptions,
        format: "CODE128",
      });
    } catch {
      // ignore
    }
  }
}

export function BarcodeSvg({
  value,
  format,
  width = 1.3,
  height = 30,
  fontSize = 10,
  displayValue = true,
  className = "",
  margin = 2,
  textMargin = 1,
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    renderBarcodeToSvg(svgRef.current, {
      value,
      format,
      width,
      height,
      fontSize,
      displayValue,
      margin,
      textMargin,
    });
  }, [value, format, width, height, fontSize, displayValue, margin, textMargin]);

  if (!value) {
    return <span className="text-[12px] text-gray-400 italic">Chưa có mã</span>;
  }

  return <svg ref={svgRef} className={className} style={{ maxWidth: "100%", height: "auto", display: "block" }} />;
}
