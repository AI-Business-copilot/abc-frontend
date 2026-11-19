import { Link } from "react-router-dom";
import {
  ArrowRight,
  Barcode,
  Boxes,
  Check,
  Clock,
  Coins,
  FileCheck,
  Layers,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  Truck,
  Zap,
} from "lucide-react";

import { useAuth } from "@/hooks/use-auth";
import "./taste-landing.css";

export function HomePage() {
  const { session, profile } = useAuth();
  const primaryCtaDestination = session
    ? profile?.onboardingRequired
      ? "/onboarding"
      : "/app"
    : "/signup";

  return (
    <div className="taste-page" data-page-type="software" data-site-kind="software">
      {/* 1. Header Opaque Bar */}
      <header className="t-header" role="banner">
        <div className="t-header-inner">
          <Link to="/" className="t-brand" aria-label="ABC Copilot Trang chủ">
            <span className="t-brand-signet" aria-hidden="true">
              ABC
            </span>
            <span className="t-brand-title">ABC Copilot</span>
            <span className="t-brand-badge">v2.4 Retail</span>
          </Link>

          <nav className="t-nav-links" aria-label="Điều hướng chính">
            <a href="#pos" className="t-nav-link">
              POS Bán Hàng
            </a>
            <a href="#fefo" className="t-nav-link">
              Kho Lô Date FEFO
            </a>
            <a href="#replenishment" className="t-nav-link">
              Dự Báo & Nhập Hàng
            </a>
            <a href="#control" className="t-nav-link">
              Minh Bạch P&L
            </a>
          </nav>

          <div className="t-header-actions">
            {session ? (
              <Link to="/app" className="t-btn t-btn--primary">
                Vào Hệ Thống
                <ArrowRight size={15} />
              </Link>
            ) : (
              <>
                <Link to="/login" className="t-btn t-btn--ghost">
                  Đăng nhập
                </Link>
                <Link to="/signup" className="t-btn t-btn--primary">
                  Dùng Thử Miễn Phí
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main role="main">
        {/* 2. Hero Screen — Exactly 1 Screen Tall */}
        <section id="hero" className="t-section" aria-labelledby="hero-title">
          <div className="t-wrap">
            <div className="t-hero-grid">
              <div className="t-hero-content">
                <div className="t-eyebrow">
                  <span className="t-live-dot" aria-hidden="true" />
                  Nền Tảng Bán Lẻ & Quản Lý Kho Chuẩn FEFO
                </div>
                <h1 id="hero-title" className="t-hero-title">
                  Vận hành bán lẻ chuẩn xác. Kiểm soát hạn dùng từng lô hàng.
                </h1>
                <p className="t-hero-lead">
                  Thu ngân quầy dưới 3 giây, tự động ưu tiên xuất lô cận date trước và dự báo đề xuất đặt hàng
                  nhà cung cấp chính xác theo dữ liệu tiêu thụ thực tế.
                </p>
                <div className="t-hero-actions">
                  <Link to={primaryCtaDestination} className="t-btn t-btn--primary t-btn--lg">
                    Bắt Đầu Miễn Phí Ngay
                    <ArrowRight size={16} />
                  </Link>
                  <a href="#pos" className="t-btn t-btn--secondary t-btn--lg">
                    Khám Phá Giải Pháp
                  </a>
                </div>
              </div>

              {/* Live Product App Frame */}
              <div className="d-win" role="region" aria-label="Bản xem trước trực tiếp giao diện bán lẻ POS và Kho Lô">
                <div className="d-win-bar">
                  <div className="d-win-dots" aria-hidden="true">
                    <span className="d-red" />
                    <span className="d-yellow" />
                    <span className="d-green" />
                  </div>
                  <div className="d-win-title">
                    <span>Cửa hàng Số 1 (Quận 1, TP.HCM)</span>
                    <span>·</span>
                    <strong>Ca Sáng (Thu ngân: Trần Thu Hà)</strong>
                  </div>
                  <span className="d-win-badge">POS Online · VietQR Ready</span>
                </div>

                <div className="d-win-body">
                  {/* Left Column: POS Terminal Live View */}
                  <div className="d-win-pane">
                    <div className="d-pane-head">
                      <div className="d-pane-title">
                        <ShoppingBag size={14} className="text-emerald-400" />
                        Đơn bán quầy #DH-84920
                      </div>
                      <span className="font-mono text-[11px] text-zinc-400">Barcode: 893500171201</span>
                    </div>

                    <table className="d-pos-table">
                      <thead>
                        <tr>
                          <th>Mặt hàng</th>
                          <th className="text-center">SL</th>
                          <th className="text-right">Đơn giá</th>
                          <th className="text-right">Thành tiền</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>
                            <span className="d-item-name">Sữa tươi tiệt trùng TH True Milk 1L</span>
                            <span className="d-item-sku">SKU: TH-MILK-1L · Lô LOT-2026-04</span>
                          </td>
                          <td className="text-center font-mono">2</td>
                          <td className="text-right d-item-price">38.000 đ</td>
                          <td className="text-right d-item-price">76.000 đ</td>
                        </tr>
                        <tr>
                          <td>
                            <span className="d-item-name">Bánh mì hoa cúc Harrys 515g</span>
                            <span className="d-item-sku">SKU: BRC-HARRYS · Lô LOT-2026-02</span>
                          </td>
                          <td className="text-center font-mono">1</td>
                          <td className="text-right d-item-price">119.000 đ</td>
                          <td className="text-right d-item-price">119.000 đ</td>
                        </tr>
                        <tr>
                          <td>
                            <span className="d-item-name">Nước yến Sanest Khánh Hòa (Lốc 6 lọ)</span>
                            <span className="d-item-sku">SKU: NY-SANEST-06 · Lô LOT-2026-11</span>
                          </td>
                          <td className="text-center font-mono">1</td>
                          <td className="text-right d-item-price">220.000 đ</td>
                          <td className="text-right d-item-price">220.000 đ</td>
                        </tr>
                      </tbody>
                    </table>

                    <div className="d-pos-total-row">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded bg-emerald-950/60 px-2 py-0.5 font-mono text-[11px] text-emerald-400 border border-emerald-800/40">
                          <Check size={12} /> VietQR Động
                        </span>
                        <span className="text-[12px] text-zinc-400">Chiết khấu: 0 đ</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] text-zinc-400 block">Tổng thanh toán:</span>
                        <span className="d-pos-total-amount">415.000 đ</span>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: FEFO Realtime Inventory Alerts */}
                  <div className="d-win-pane">
                    <div className="d-pane-head">
                      <div className="d-pane-title">
                        <Clock size={14} className="text-amber-400" />
                        Giám sát hạn sử dụng FEFO
                      </div>
                      <span className="font-mono text-[11px] text-zinc-400">3 Lô hàng cần chú ý</span>
                    </div>

                    <div className="d-alert-card">
                      <div className="d-alert-header">
                        <strong className="text-[12px] text-white">Bánh mì hoa cúc Harrys</strong>
                        <span className="d-alert-tag d-tag-warning">Cận Hạn 6 Ngày</span>
                      </div>
                      <div className="d-alert-body">
                        Lô <code>LOT-2026-02</code> · HSD: 25/11/2026.
                        <br />
                        <strong>Hành động:</strong> Đã kích hoạt xuất bán trước & gợi ý giảm giá 15% quầy.
                      </div>
                    </div>

                    <div className="d-alert-card">
                      <div className="d-alert-header">
                        <strong className="text-[12px] text-white">Sữa tươi TH True Milk 1L</strong>
                        <span className="d-alert-tag d-tag-warning">Cận Hạn 18 Ngày</span>
                      </div>
                      <div className="d-alert-body">
                        Lô <code>LOT-2026-04</code> · Tồn 14 hộp.
                        <br />
                        <strong>Hành động:</strong> Ưu tiên xuất trước lô LOT-2026-09 (còn 120 ngày).
                      </div>
                    </div>

                    <div className="d-alert-card">
                      <div className="d-alert-header">
                        <strong className="text-[12px] text-white">Nước yến Sanest Khánh Hòa</strong>
                        <span className="d-alert-tag d-tag-safe">An Toàn 240 Ngày</span>
                      </div>
                      <div className="d-alert-body">
                        Lô <code>LOT-2026-11</code> · Tồn 48 lốc. Chu kỳ bán ổn định 4 lốc/ngày.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Section: POS Quầy & Thu Ngân Siêu Tốc */}
        <section id="pos" className="t-section" aria-labelledby="pos-title">
          <div className="t-wrap">
            <div className="t-section-head">
              <div className="t-eyebrow">
                <Zap size={13} />
                Thanh Toán Siêu Tốc
              </div>
              <h2 id="pos-title" className="t-section-h2">
                Bán hàng tại quầy nhanh dưới 3 giây. Tích hợp VietQR động.
              </h2>
              <p className="t-section-sub">
                Tối ưu hóa từng thao tác thu ngân: quét barcode tức thì, tự động áp bảng giá & khuyến mãi, thanh toán
                không dùng tiền mặt khớp lệnh ngay lập tức.
              </p>
            </div>

            <div className="t-grid-3">
              <div className="t-card">
                <div className="t-card-icon">
                  <Barcode size={20} />
                </div>
                <h3 className="t-card-title">Quét Barcode &amp; Nhận Diện Tức Thì (&lt; 100ms)</h3>
                <p className="t-card-desc">
                  Tương thích hoàn hảo với mọi đầu đọc mã vạch USB/Bluetooth và camera điện thoại. Hỗ trợ nhiều đơn vị
                  quy đổi (hộp, lốc, thùng) chính xác.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Mã Barcode: 893500171201</span>
                    <span className="text-emerald-400">Match 100%</span>
                  </div>
                  <div>Quy cách: Thùng 12 Lốc · Tồn khả dụng: 38 thùng</div>
                </div>
              </div>

              <div className="t-card">
                <div className="t-card-icon">
                  <QrCode size={20} />
                </div>
                <h3 className="t-card-title">VietQR Động Khớp Lệnh Tức Thì</h3>
                <p className="t-card-desc">
                  Màn hình tự động hiển thị mã QR kèm đúng số tiền của đơn hàng. Khách chuyển khoản xong, hệ thống nhận
                  webhook và chốt đơn trong 1.2 giây mà không cần chụp sao kê.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>VietQR Napas247</span>
                    <span className="text-emerald-400">Xác nhận tự động</span>
                  </div>
                  <div>Giao dịch: 415.000 đ · MBBank · Ref: ABC84920</div>
                </div>
              </div>

              <div className="t-card">
                <div className="t-card-icon">
                  <Coins size={20} />
                </div>
                <h3 className="t-card-title">Quản Lý Ca Tiền Mặt Minh Bạch</h3>
                <p className="t-card-desc">
                  Quy trình mở ca, ghi nhận tiền đầu ca, hạch toán phiếu chi tạm ứng và bàn giao tiền cuối ca chuẩn xác.
                  Loại trừ hoàn toàn nguy cơ lệch tiền khi đổi ca.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Chốt ca #CS-041</span>
                    <span className="text-emerald-400">Lệch: 0 đ</span>
                  </div>
                  <div>Đầu ca: 2.000.000 đ · Thu mặt: 6.840.000 đ · Kết ca: 8.840.000 đ</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Section: Kho Lô & Hạn Sử Dụng FEFO */}
        <section id="fefo" className="t-section" aria-labelledby="fefo-title">
          <div className="t-wrap">
            <div className="t-section-head">
              <div className="t-eyebrow">
                <Boxes size={13} />
                Kho Lô Date Chuyên Sâu
              </div>
              <h2 id="fefo-title" className="t-section-h2">
                Quản lý kho theo lô và hạn dùng FEFO. Không còn rủi ro hủy hàng.
              </h2>
              <p className="t-section-sub">
                Thuật toán First-Expired-First-Out tự động ưu tiên xuất các lô hàng cận date trước khi bán lẻ hoặc điều
                chuyển kho, bảo toàn tối đa biên lợi nhuận cho cửa hàng.
              </p>
            </div>

            <div className="t-grid-3">
              <div className="t-card">
                <div className="t-card-icon">
                  <Clock size={20} />
                </div>
                <h3 className="t-card-title">3 Cấp Độ Giám Sát Hạn Dùng</h3>
                <p className="t-card-desc">
                  Tự động phân nhóm trực quan: An toàn (Xanh), Cảnh báo cận hạn 30 ngày (Vàng), và Quá hạn (Đỏ). Nhân
                  viên luôn biết chính xác lô nào cần xử lý ngay trên quầy kệ.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1">
                    <span className="text-amber-400">Cận date: 8 mặt hàng</span>
                    <span className="text-red-400">Quá hạn: 0</span>
                  </div>
                  <div>Cảnh báo tự động gửi qua Web & Ứng dụng di động</div>
                </div>
              </div>

              <div className="t-card">
                <div className="t-card-icon">
                  <Layers size={20} />
                </div>
                <h3 className="t-card-title">Kiểm Kê Kho Không Gián Đoạn</h3>
                <p className="t-card-desc">
                  Nhân viên sử dụng app điện thoại quét mã vạch kiểm đếm từng quầy kệ trong khi cửa hàng vẫn mở cửa bán
                  hàng bình thường. Hệ thống tự động tính sai lệch và lập phiếu cân bằng tồn kho.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Đợt kiểm kê #KK-2026-11</span>
                    <span className="text-emerald-400">Khớp 99.4%</span>
                  </div>
                  <div>Đã kiểm: 1.420 SKU · Phiếu cân bằng tồn: Tự động ghi nhận</div>
                </div>
              </div>

              <div className="t-card">
                <div className="t-card-icon">
                  <FileCheck size={20} />
                </div>
                <h3 className="t-card-title">Quy Trình Xuất Hủy & Thanh Lý</h3>
                <p className="t-card-desc">
                  Phân loại rõ lý do hư hỏng, vỡ bao bì hoặc cận hạn. Tạo phiếu xuất hủy có đính kèm bằng chứng ảnh và
                  chữ ký xác nhận của quản lý, kiểm soát thất thoát tới từng hào.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Phiếu hủy #SCRAP-012</span>
                    <span className="text-zinc-400">Đã duyệt</span>
                  </div>
                  <div>Lý do: Vỡ bao bì vận chuyển · Ảnh chứng từ: 2 tệp</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Section: Dự Báo Nhu Cầu & Đề Xuất Nhập Hàng (AI Replenishment) */}
        <section id="replenishment" className="t-section" aria-labelledby="replenishment-title">
          <div className="t-wrap">
            <div className="t-section-head">
              <div className="t-eyebrow">
                <TrendingUp size={13} />
                Tối Ưu Vốn & Dự Báo Tiêu Thụ
              </div>
              <h2 id="replenishment-title" className="t-section-h2">
                Dự báo nhu cầu và tự động sinh đề xuất nhập hàng (AI Replenishment).
              </h2>
              <p className="t-section-sub">
                Kết hợp tốc độ bán hàng thực tế 14 ngày, thời gian giao hàng (Lead Time) và tồn an toàn (Safety Stock)
                để gợi ý đơn đặt hàng nhà cung cấp đúng số lượng và đúng thời điểm.
              </p>
            </div>

            {/* Hub Diagram Lanes */}
            <div className="t-diagram-hub" role="region" aria-label="Sơ đồ tính toán đề xuất nhập hàng tự động">
              <div className="t-lane-box">
                <span className="t-lane-badge">Đầu Vào Thực Tế</span>
                <div className="t-lane-title">Tồn Kho & Tốc Độ Bán</div>
                <div className="t-lane-stat">
                  • Tồn kho khả dụng: <strong>32 hộp</strong>
                  <br />
                  • Bán trung bình 14 ngày: <strong>16 hộp/ngày</strong>
                  <br />• Đơn PO đang giao: <strong>0 hộp</strong>
                </div>
              </div>

              <div className="t-lane-arrow" aria-hidden="true">
                <ArrowRight size={22} />
              </div>

              <div className="t-lane-box">
                <span className="t-lane-badge">Mô Hình Dự Báo</span>
                <div className="t-lane-title">Thuật Toán Replenishment</div>
                <div className="t-lane-stat">
                  • Dự báo nhu cầu 7 ngày: <strong>112 hộp</strong>
                  <br />
                  • Tồn an toàn (Safety Stock): <strong>32 hộp</strong>
                  <br />• Lead Time nhà cung cấp: <strong>2 ngày</strong>
                </div>
              </div>

              <div className="t-lane-arrow" aria-hidden="true">
                <ArrowRight size={22} />
              </div>

              <div className="t-lane-box">
                <span className="t-lane-badge">Kết Quả Hành Động</span>
                <div className="t-lane-title">Phiếu Đặt Hàng Nháp (Draft PO)</div>
                <div className="t-lane-stat">
                  • Đề xuất đặt thêm: <strong className="text-emerald-400">120 hộp</strong>
                  <br />
                  • Quy cách đặt: <strong>10 thùng nguyên</strong>
                  <br />• Nhà Cung Cấp: <strong>TH Milk Vietnam</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Section: Minh Bạch Dòng Tiền & Quản Trị Chuỗi */}
        <section id="control" className="t-section" aria-labelledby="control-title">
          <div className="t-wrap">
            <div className="t-section-head">
              <div className="t-eyebrow">
                <ShieldCheck size={13} />
                Quản Trị Minh Bạch
              </div>
              <h2 id="control-title" className="t-section-h2">
                Minh bạch dòng tiền, đối soát nhà cung cấp và phân quyền chống gian lận.
              </h2>
              <p className="t-section-sub">
                Báo cáo lãi gộp thực theo từng mặt hàng sau khi trừ giá vốn lô, quản lý công nợ nhà cung cấp và phân
                quyền vai trò nhân sự chặt chẽ.
              </p>
            </div>

            <div className="t-grid-3">
              <div className="t-card">
                <div className="t-card-icon">
                  <TrendingUp size={20} />
                </div>
                <h3 className="t-card-title">Báo Cáo Lãi Gộp & P&L Tức Thời</h3>
                <p className="t-card-desc">
                  Tính toán giá vốn chính xác theo từng đợt nhập hàng. Bóc tách doanh thu thuần, tiền vốn hàng bán
                  (COGS), chi phí vận hành ca trực và lãi ròng ngay trong ngày.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Lợi Nhuận Gộp Tháng 11</span>
                    <span className="text-emerald-400">Biên độ: 28.6%</span>
                  </div>
                  <div>Doanh thu: 342.500.000 đ · Lãi gộp: 97.955.000 đ</div>
                </div>
              </div>

              <div className="t-card">
                <div className="t-card-icon">
                  <Truck size={20} />
                </div>
                <h3 className="t-card-title">Đối Soát Nhà Cung Cấp & Công Nợ</h3>
                <p className="t-card-desc">
                  Theo dõi từng đơn nhập hàng, đối chiếu số lượng thực nhận so với phiếu giao hàng của NCC. Quản lý hạn
                  thanh toán công nợ gối đầu và nhắc nhở chi trả đúng hạn.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Công nợ TH Milk</span>
                    <span className="text-amber-400">Hạn: 5 ngày</span>
                  </div>
                  <div>Đã nhận hàng 100% · Dư nợ: 18.400.000 đ · Chiết khấu: 2%</div>
                </div>
              </div>

              <div className="t-card">
                <div className="t-card-icon">
                  <ShieldCheck size={20} />
                </div>
                <h3 className="t-card-title">Phân Quyền RBAC & Audit Log</h3>
                <p className="t-card-desc">
                  Tách biệt quyền hạn giữa Chủ cửa hàng, Quản lý kho và Thu ngân. Mọi thao tác hủy đơn, sửa giá hoặc
                  điều chỉnh tồn kho đều được ghi nhận nhật ký hệ thống đầy đủ.
                </p>
                <div className="t-card-visual font-mono text-[11px] text-zinc-400">
                  <div className="flex justify-between border-b border-zinc-800 pb-1 mb-1 text-zinc-300">
                    <span>Audit Log Trực Tuyến</span>
                    <span className="text-emerald-400">Ghi vết 100%</span>
                  </div>
                  <div>Actor: NV-ThuNgan-02 · Sửa đơn: Bị chặn (Yêu cầu PIN Quản lý)</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Closing Call To Action Section */}
        <section id="closing" className="t-section" aria-labelledby="closing-title">
          <div className="t-wrap">
            <div className="t-close-box">
              <div className="t-close-text">
                <h2 id="closing-title">Sẵn sàng hiện đại hóa vận hành cửa hàng của bạn?</h2>
                <p>
                  Khởi tạo không gian kinh doanh trong 3 phút. Đồng bộ tức thì giữa quầy thu ngân Web và thiết bị di
                  động.
                </p>
              </div>
              <div className="t-close-actions">
                <Link to={primaryCtaDestination} className="t-btn t-btn--primary t-btn--lg">
                  Tạo Cửa Hàng Miễn Phí
                  <ArrowRight size={16} />
                </Link>
                <Link to="/login" className="t-btn t-btn--secondary t-btn--lg">
                  Đăng Nhập Hệ Thống
                </Link>
              </div>
            </div>

            {/* Clean Footer Row */}
            <footer className="t-footer" role="contentinfo">
              <div className="flex items-center gap-2">
                <span className="t-brand-signet" style={{ width: 24, height: 24, fontSize: 10 }}>
                  ABC
                </span>
                <span>© 2026 ABC Copilot. Nền tảng quản trị bán lẻ & kho hàng thông minh.</span>
              </div>
              <div className="t-footer-links">
                <a href="#pos">POS Bán Hàng</a>
                <a href="#fefo">Kho FEFO</a>
                <a href="#replenishment">Dự Báo & PO</a>
                <a href="#control">Báo Cáo P&L</a>
                <Link to="/login">Đăng Nhập</Link>
              </div>
            </footer>
          </div>
        </section>
      </main>
    </div>
  );
}
