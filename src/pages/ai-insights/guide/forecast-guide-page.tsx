import { BookOpen } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

import { AppLayout } from "@/components/layout/app-layout";
import type { GuideSection } from "../today/guide-link";
import "./forecast-guide.css";

/**
 * Layer 4: how the forecast and the shop's adjustments are made. Each article reads at three depths: "Đọc nhanh" (one or two
 * sentences, always shown), "Chi tiết" (how it works, in words) and "Công thức & tham số" (the formulas and the numbers the
 * code runs with, folded). The figures here mirror abc-backend `forecast-factors.ts` (FACTOR_RULES, EVENT_SPECS),
 * `forecast-accuracy.ts` (CORRECTION) and `forecast-behaviour.ts` (BEHAVIOUR_RULES); change them together.
 */

type Group = { title: string; articles: Array<{ id: GuideSection; title: string }> };

const GROUPS: Group[] = [
  { title: "Tổng quan", articles: [
    { id: "du-bao", title: "Dự báo bán hàng là gì" },
    { id: "gioi-han", title: "Dự báo làm được gì, không làm được gì" },
  ] },
  { title: "Mô hình dự báo", articles: [
    { id: "mo-hinh", title: "Mô hình AI và dữ liệu đầu vào" },
    { id: "yeu-to", title: "Yếu tố ảnh hưởng" },
    { id: "khoang-du-bao", title: "Khoảng có thể bán" },
    { id: "cach-don-gian", title: "Khi nào dùng cách tính đơn giản" },
  ] },
  { title: "Tự điều chỉnh theo cửa hàng", articles: [
    { id: "dieu-chinh", title: "Nguyên tắc tự điều chỉnh" },
    { id: "muc-ban", title: "Điều chỉnh mức bán" },
    { id: "thu-trong-tuan", title: "Thứ trong tuần" },
    { id: "chu-ky-thang", title: "Chu kỳ trong tháng" },
    { id: "khuyen-mai", title: "Khuyến mãi" },
    { id: "dip-le", title: "Dịp lễ" },
    { id: "khuyen-mai-dip-le", title: "Khuyến mãi trùng dịp lễ" },
    { id: "dac-diem", title: "Lịch sử bán của nhóm hàng" },
  ] },
  { title: "Đánh giá và kiểm chứng", articles: [
    { id: "sai-so", title: "Cách đo sai số" },
    { id: "kiem-chung", title: "Dự báo được kiểm chứng thế nào" },
    { id: "do-tin-cay", title: "Nhãn chất lượng dự báo" },
  ] },
  { title: "Ứng dụng vào kinh doanh", articles: [
    { id: "canh-bao", title: "Từ dự báo đến cảnh báo hết hàng" },
    { id: "thuat-ngu", title: "Thuật ngữ" },
  ] },
];

function Article({ id, title, quick, children, formula, openFormulas }: {
  id: GuideSection; title: string; quick: ReactNode; children?: ReactNode; formula?: ReactNode; openFormulas: boolean;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="fg-section" id={id}>
      <h3 id={`${id}-title`}>{title}</h3>
      <div className="fg-quick"><span className="fg-level">Đọc nhanh</span>{quick}</div>
      {children && <div className="fg-detail"><span className="fg-level">Chi tiết</span>{children}</div>}
      {formula && (
        <details className="fg-formula-block" key={String(openFormulas)} open={openFormulas}>
          <summary>Công thức &amp; tham số</summary>
          {formula}
        </details>
      )}
    </section>
  );
}

const Formula = ({ children }: { children: string }) => <pre className="fg-formula">{children}</pre>;

function Params({ rows, label }: { rows: Array<[string, string]>; label: string }) {
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fg-table">
        <caption className="sr-only">{label}</caption>
        <thead><tr><th>Tham số</th><th>Giá trị</th></tr></thead>
        <tbody>{rows.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

const EVENT_WINDOWS: Array<[string, string, string, string, string]> = [
  ["Tết", "Tết", "21 ngày", "7 ngày", "14 ngày"],
  ["Valentine, 8/3, 20/10, Ngày của Mẹ", "Dịp tặng quà", "5 ngày", "1 ngày", "2 ngày"],
  ["20/11", "Dịp tặng quà", "4 ngày", "1 ngày", "1 ngày"],
  ["Trung thu", "Dịp tặng quà", "7 ngày", "1 ngày", "3 ngày"],
  ["Giáng sinh", "Dịp tặng quà", "10 ngày", "3 ngày", "7 ngày"],
  ["9/9, 10/10, 11/11, 12/12", "Ngày hội mua sắm", "2 ngày", "1 ngày", "2 ngày"],
  ["Black Friday", "Ngày hội mua sắm", "3 ngày", "3 ngày", "3 ngày"],
  ["Tựu trường", "Mùa tựu trường", "14 ngày", "1 ngày", "5 ngày"],
];

const TERMS: Array<[string, string]> = [
  ["Dự báo", "Số lượng khách có thể mua trong những ngày tới nếu cửa hàng có đủ hàng để bán."],
  ["Dự báo gốc (của mô hình)", "Số mô hình AI dự báo, trước khi điều chỉnh theo những gì hệ thống học được từ cửa hàng."],
  ["Khoảng có thể bán", "Số bán thật thường rơi vào khoảng này (khoảng 8 trên 10 lần). Số bán thật vẫn có thể nằm ngoài khoảng."],
  ["Mức bán ngày thường", "Số bán trung bình của những ngày còn hàng, không khuyến mãi, không dịp lễ."],
  ["Yếu tố ảnh hưởng", "Thứ làm dự báo tăng hay giảm mà mô hình tự tính, như khuyến mãi sắp tới hay ngày nghỉ. Phần trăm là dự báo thay đổi bao nhiêu khi bỏ yếu tố đó ra."],
  ["Điều chỉnh theo cửa hàng", "Phần hệ thống tự sửa thêm sau khi so dự báo trước đây với số bán thật của chính cửa hàng."],
  ["Hệ số", "Con số nhân vào dự báo. ×1,2 là tăng 20% so với trước khi áp hệ số đó; ×1 là không đổi."],
  ["Đang dùng / áp vào kỳ này", "Một điều chỉnh đang dùng chỉ đổi dự báo vào những ngày nó áp vào. Ví dụ điều chỉnh khuyến mãi đang dùng nhưng 28 ngày tới không có khuyến mãi thì không đổi gì."],
  ["Dữ liệu hợp lệ", "Những ngày, tuần hay đợt đủ điều kiện để học và kiểm tra: còn hàng, cửa hàng mở, đã có dự báo trước đó. Không phải mọi ngày cửa hàng mở đều được tính."],
  ["Tỷ lệ sai số (WAPE)", "Tổng phần dự báo lệch so với số bán thật, chia cho tổng số bán thật. 20% nghĩa là cứ bán 100 cái thì dự báo lệch khoảng 20 cái."],
  ["Mức cải thiện sai số", "Sai số giảm bao nhiêu phần so với trước khi điều chỉnh. Từ 24% xuống 21,6% là giảm 10% (tức 2,4 điểm phần trăm)."],
  ["Sai số trung bình (MAE)", "Trung bình mỗi tuần dự báo lệch bao nhiêu sản phẩm, không kể lệch lên hay xuống."],
  ["Xu hướng sai lệch (Bias)", "Dự báo hay cao hơn (dương, dự báo thừa) hay thấp hơn (âm, dự báo thiếu) số bán thật. Gần 0 là không nghiêng về bên nào."],
  ["Kiểm tra lại (dự báo lùi)", "Dự báo lại các tuần đã qua chỉ với dữ liệu có trước tuần đó, rồi so với số đã bán."],
  ["Co rút", "Khi bằng chứng còn ít, hệ thống chỉ giữ một phần độ lệch đo được, kéo hệ số về gần ×1."],
  ["Trung bình 28 ngày, SES, Croston", "Các cách dự báo đơn giản dùng để so sánh: lấy trung bình gần đây, trung bình có trọng số nghiêng về ngày gần, và cách dành cho hàng bán lẻ tẻ."],
];

export function ForecastGuidePage() {
  const { hash } = useLocation();
  const [openFormulas, setOpenFormulas] = useState(false);
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: "start" });
  }, [hash]);
  const a = { openFormulas };

  return (
    <AppLayout contentClassName="ai-insights-content">
      <main className="bd-page fg-page">
        <header className="ai-header">
          <div className="ai-header-main">
            <h1><BookOpen aria-hidden="true" size={22} /> Cách hệ thống dự báo</h1>
            <p>
              Giải thích cách hệ thống ước tính số bán sắp tới và tự điều chỉnh theo cửa hàng. Mỗi bài có phần <strong>Đọc nhanh</strong>,
              phần <strong>Chi tiết</strong> và phần <strong>Công thức &amp; tham số</strong> (thu gọn sẵn) cho người muốn kiểm chứng.
              Để quyết định nhập hàng, chỉ cần các thẻ cảnh báo.
            </p>
          </div>
        </header>

        <div className="fg-layout">
          <nav aria-label="Mục lục" className="fg-toc">
            <button aria-pressed={openFormulas} className="fg-toggle" onClick={() => setOpenFormulas((value) => !value)} type="button">
              {openFormulas ? "Thu gọn mọi công thức" : "Mở mọi công thức"}
            </button>
            <ol>{GROUPS.map((group) => (
              <li key={group.title}>
                <span className="fg-toc-group">{group.title}</span>
                <ul>{group.articles.map((item) => <li key={item.id}><a href={`#${item.id}`}>{item.title}</a></li>)}</ul>
              </li>
            ))}</ol>
          </nav>

          <article className="fg-body">
            {/* ------------------------------------------------------------ 1 */}
            <h2 className="fg-group-title">1. Tổng quan</h2>

            <Article {...a} id="du-bao" title="Dự báo bán hàng là gì"
              quick={<p>Mỗi đêm, hệ thống ước tính số lượng có thể bán của từng mã hàng cho <strong>từng ngày trong 28 ngày tới</strong>. Đây là nhu cầu nếu có đủ hàng để bán, không phải số chắc chắn bán được.</p>}
              formula={<>
                <Formula>{"dự báo(d) = mô hình(d) × hệ số mức bán × hệ số theo cửa hàng(d)\n\nhệ số theo cửa hàng(d) = thứ × chu kỳ tháng × khuyến mãi × dịp lễ × khuyến mãi trùng dịp\n                        (giữ trong ×0,5 đến ×2)\nhệ số mức bán: ×0,7 đến ×1,5, riêng từng mã hàng"}</Formula>
                <p>Điều chỉnh nào chưa dùng, hoặc không áp vào ngày d, thì bằng ×1. Dự báo được làm lại mỗi đêm từ số bán đến hết hôm trước.</p>
              </>}
            >
              <p>Dự báo đi qua bốn bước:</p>
              <ol>
                <li>Thu số bán đến hết hôm qua, tồn kho, khuyến mãi đã lên lịch, ngày nghỉ và giá bán.</li>
                <li>Mô hình AI ước tính số bán từng ngày (tab <em>Dự báo bán hàng</em>).</li>
                <li>Hệ thống điều chỉnh theo những gì học được từ chính cửa hàng (tab <em>Điều chỉnh theo cửa hàng</em>).</li>
                <li>Dự báo được dùng để tính ngày có thể hết hàng và đề xuất nhập (tab <em>Cảnh báo &amp; xử lý</em>).</li>
              </ol>
            </Article>

            <Article {...a} id="gioi-han" title="Dự báo làm được gì, không làm được gì"
              quick={<p>Dự báo giúp ước lượng nhu cầu để nhập hàng hợp lý, nhưng <strong>không thể chính xác tuyệt đối</strong>. Vì vậy luôn có khoảng có thể bán đi kèm.</p>}
            >
              <ul>
                <li>Với mã hàng bán vài cái mỗi ngày, phần lớn sai số đến từ dao động ngẫu nhiên mà không cách nào đoán được.</li>
                <li>Dự báo theo từng mã hàng (từng màu, từng size), nên số nhỏ và dao động mạnh hơn dự báo theo cả sản phẩm.</li>
                <li>Hệ thống chỉ biết những gì đã nhập vào: không biết đối thủ giảm giá, thời tiết hay một bài đăng bất ngờ trên mạng xã hội.</li>
                <li>Điều chỉnh theo cửa hàng cần thời gian: 8 tuần cho thứ trong tuần, vài đợt cho khuyến mãi, khoảng 8 tháng hợp lệ cho chu kỳ tháng.</li>
                <li>Ngày cửa hàng mở nhưng không ghi nhận đơn nào được hiểu là bán được 0. Nếu máy bán hàng ngừng ghi nhận vài ngày, độ lệch đo được sẽ cao hơn thực tế.</li>
                <li>Mã hàng dùng cách tính đơn giản không có phần tăng giảm theo thứ, khuyến mãi hay dịp lễ.</li>
              </ul>
            </Article>

            {/* ------------------------------------------------------------ 2 */}
            <h2 className="fg-group-title">2. Mô hình dự báo</h2>

            <Article {...a} id="mo-hinh" title="Mô hình AI và dữ liệu đầu vào"
              quick={<p>Mô hình AI (LightGBM) học cách số bán thay đổi theo ngày trong tuần, khuyến mãi, dịp lễ, giá bán và số bán gần đây, rồi ước tính số bán từng ngày.</p>}
              formula={<Params label="Thông số của mô hình dự báo" rows={[
                ["Loại mô hình", "LightGBM: nhiều cây quyết định cộng dồn (gradient boosting)"],
                ["Mục tiêu", "Số bán từng ngày của một mã hàng, cho 28 ngày tới"],
                ["Lịch sử gửi vào", "Tối đa 400 ngày gần nhất của mã hàng"],
                ["Ngày bỏ qua khi học", "Ngày hết hàng, ngày cửa hàng nghỉ"],
                ["Phiên bản", "Ghi ở phần thông tin kỹ thuật cuối tab Dự báo bán hàng"],
              ]} />}
            >
              <p>Mỗi cây quyết định chia theo điều kiện, ví dụ "giảm từ 15% trở lên <em>và</em> còn 2 ngày tới 11/11". Mô hình không dùng một công thức cố định kiểu "mức nền cộng phần tăng", nên học được các tác động chồng lên nhau. Mô hình đọc:</p>
              <ul>
                <li>Số bán gần đây và cùng kỳ năm trước, bỏ những ngày hết hàng.</li>
                <li>Thứ trong tuần, ngày trong tháng, ngày nghỉ lễ, kỳ nhận lương.</li>
                <li>Khuyến mãi đã lên kế hoạch và mức giảm của từng ngày.</li>
                <li>Các dịp lễ và ngày hội mua sắm: Tết, 8/3, 20/10, 20/11, Giáng sinh, 11/11, 12/12, Black Friday, mùa tựu trường…</li>
                <li>Ngày cửa hàng nghỉ đã khai báo.</li>
                <li>Giá bán hiện tại so với 28 và 56 ngày trước, lần đổi giá gần nhất. Giá bán là dữ liệu đầu vào của mô hình, không phải một điều chỉnh theo cửa hàng.</li>
              </ul>
            </Article>

            <Article {...a} id="yeu-to" title="Yếu tố ảnh hưởng"
              quick={<p>Yếu tố ảnh hưởng là phần mô hình tự tính từ kế hoạch sắp tới: khuyến mãi, dịp lễ, ngày nghỉ, đổi giá bán.</p>}
              formula={<>
                <Formula>{"mức ảnh hưởng = dự báo có yếu tố ÷ dự báo khi bỏ yếu tố − 1"}</Formula>
                <Params label="Phạm vi đo mức ảnh hưởng" rows={[
                  ["Khuyến mãi, đổi giá bán", "Đo trên tổng 14 ngày tới"],
                  ["Dịp lễ, ngày nghỉ", "Đo trên tổng 28 ngày tới"],
                  ["Không hiển thị", "Yếu tố làm dự báo đổi dưới 3%"],
                ]} />
              </>}
            >
              <p>Mức ảnh hưởng được đo bằng cách <strong>bỏ từng yếu tố ra rồi hỏi lại mô hình</strong>. Ví dụ "Khuyến mãi +30%" nghĩa là nếu không có đợt khuyến mãi thì dự báo 14 ngày tới thấp hơn khoảng 30%. Các phần trăm không cộng thẳng với nhau, vì các yếu tố tác động chồng lên nhau.</p>
              <p>Khác với điều chỉnh theo cửa hàng, đây là những gì mô hình đã học từ dữ liệu huấn luyện, không phải học riêng từ cửa hàng này.</p>
            </Article>

            <Article {...a} id="khoang-du-bao" title="Khoảng có thể bán"
              quick={<p>Khoảng mà số bán thật nhiều khả năng rơi vào, <strong>khoảng 8 trên 10 lần</strong>. Khoảng càng hẹp thì dự báo càng chắc.</p>}
              formula={<>
                <Formula>{"cận dưới = mức mà 10% khả năng bán thấp hơn (phân vị 10)\ncận trên = mức mà 10% khả năng bán cao hơn (phân vị 90)"}</Formula>
                <p>Hiệu chỉnh theo cửa hàng: cận trên và cận dưới được nới rộng hoặc thu hẹp bằng một hệ số riêng cho tuần thường và cho tuần có khuyến mãi hoặc dịp lễ. Hiệu chỉnh chỉ dùng khi có đủ số tuần trọn vẹn (mặc định 60 tuần) và thử trên các tuần gần nhất cho thấy khoảng sát với thực tế hơn.</p>
              </>}
            >
              <p>Muốn hạn chế hết hàng thì nhập gần cận trên; muốn hạn chế tồn kho thì nhập gần cận dưới. Con số 8 trên 10 nói về độ rộng của khoảng, không phải khả năng bán được đúng số dự báo.</p>
            </Article>

            <Article {...a} id="cach-don-gian" title="Khi nào dùng cách tính đơn giản"
              quick={<p>Khi số liệu của một mã hàng chưa đủ cho mô hình AI, hệ thống dùng <strong>mức bán trung bình 28 ngày gần nhất</strong> và ghi rõ lý do trong tab dự báo.</p>}
            >
              <ul>
                <li>Có nhiều ngày hết hàng hoặc nghỉ bán gần đây nên số liệu chưa ổn định.</li>
                <li>Mã hàng bán rất chậm (dưới 1 sản phẩm mỗi 5 ngày).</li>
                <li>Kỳ dự báo nằm ngoài lịch ngày lễ mà hệ thống hỗ trợ.</li>
                <li>Trên các tuần gần đây của mã hàng, mức bán trung bình có sai số thấp hơn mô hình AI.</li>
              </ul>
              <p>Cách tính đơn giản không có phần tăng giảm theo thứ, khuyến mãi hay dịp lễ, nên các điều chỉnh theo cửa hàng cũng không áp vào.</p>
            </Article>

            {/* ------------------------------------------------------------ 3 */}
            <h2 className="fg-group-title">3. Tự điều chỉnh theo cửa hàng</h2>

            <Article {...a} id="dieu-chinh" title="Nguyên tắc tự điều chỉnh"
              quick={<p>Mô hình học từ dữ liệu chung nên chưa biết thói quen riêng của cửa hàng bạn. Hệ thống so dự báo trước đây với số bán thật để <strong>sửa phần còn lệch</strong>, và chỉ sửa khi đủ bằng chứng.</p>}
              formula={<>
                <p><strong>Tỷ lệ thô</strong> của một điều chỉnh, trên những ngày nó áp vào:</p>
                <Formula>{"R = Σ bán thật ÷ Σ (dự báo mô hình × mức của mã hàng × các hệ số đã áp trước)"}</Formula>
                <p>"Mức của mã hàng" là tỷ lệ bán thật ÷ dự báo trên các ngày thường của chính mã hàng trong tuần đó (cần ít nhất 3 ngày), để điều chỉnh chỉ đo hình dạng (thứ nào, đợt nào bán lệch), không đo mã hàng nào bán chạy hơn.</p>
                <p><strong>Co rút</strong> về ×1 theo số bằng chứng n (tuần, tháng hoặc đợt), với mức neo k:</p>
                <Formula>{"H = 1 + (R − 1) × n ÷ (n + k)"}</Formula>
                <p>Khi n = k, hệ số chỉ giữ một nửa độ lệch. Sau đó H được giữ trong giới hạn của từng loại.</p>
                <p><strong>Sai số khi kiểm tra</strong> (cộng theo nhóm: cả cửa hàng mỗi ngày với thứ và tháng; một mã hàng một tuần với khuyến mãi và dịp lễ):</p>
                <Formula>{"sai số = Σ |bán thật − dự báo| ÷ Σ bán thật\nđạt khi: sai số sau điều chỉnh < sai số trước × 0,95"}</Formula>
                <Params label="Quy tắc chung của các điều chỉnh" rows={[
                  ["Độ lệch tối thiểu", "|H − 1| từ 5% trở lên, nếu không là Không cần chỉnh"],
                  ["Mức giảm sai số tối thiểu", "5% (tương đối), cả khi kiểm tra riêng và khi tính chung"],
                  ["Dữ liệu kiểm tra tối thiểu", "40 ngày-sản phẩm"],
                  ["Thứ tự xét", "Thứ → chu kỳ tháng → khuyến mãi → dịp lễ → khuyến mãi trùng dịp"],
                  ["Tích các hệ số một ngày", "×0,5 đến ×2"],
                ]} />
              </>}
            >
              <p>Các điều chỉnh <strong>không thay mô hình</strong> đoán khuyến mãi hay dịp lễ; chúng chỉ sửa phần mô hình còn đoán lệch ở cửa hàng này. Mọi điều chỉnh đều theo ba nguyên tắc:</p>
              <ol>
                <li><strong>Ít bằng chứng thì chỉnh ít.</strong> Bằng chứng được đếm theo số tuần hoặc số đợt, không theo số mã hàng, vì các mã hàng bán cùng ngày chịu chung một hoàn cảnh.</li>
                <li><strong>Phải qua hai lần kiểm tra.</strong> Điều chỉnh học từ dữ liệu cũ, rồi thử trên những tuần, tháng hoặc đợt mới nhất. Nó chỉ được dùng khi làm sai số giảm ít nhất 5% trên chính những ngày nó áp vào, và vẫn giảm ít nhất 5% khi tính chung với các điều chỉnh đang dùng.</li>
                <li><strong>Có giới hạn</strong> để không chỉnh quá tay.</li>
              </ol>
              <p>Mỗi điều chỉnh có một trong các trạng thái:</p>
              <ul>
                <li><strong>Đang dùng</strong>: đã qua cả hai lần kiểm tra.</li>
                <li><strong>Không cần chỉnh</strong>: dự báo đã sát, độ lệch dưới 5%.</li>
                <li><strong>Chưa dùng</strong>: chỉnh thử không làm dự báo sát hơn, hoặc không sát hơn khi tính chung với các điều chỉnh đang dùng.</li>
                <li><strong>Đang chờ kiểm chứng</strong>: đã đủ dữ liệu để học, đang chờ đủ tuần hoặc đợt mới nhất để thử.</li>
                <li><strong>Đang chờ dữ liệu</strong>: chưa đủ số tuần, số tháng hoặc số đợt.</li>
              </ul>
              <p><strong>Đang dùng chưa chắc đã áp vào kỳ dự báo đang xem.</strong> Điều chỉnh khuyến mãi chỉ áp vào ngày có khuyến mãi, điều chỉnh dịp lễ chỉ áp vào những ngày quanh dịp. Cột "28 ngày tới" trong tab điều chỉnh cho biết từng điều chỉnh có áp vào mã hàng đang xem hay không.</p>
              <p>Điều chỉnh khuyến mãi và dịp lễ được đo theo nhóm mã hàng phản ứng giống nhau (ví dụ "các sản phẩm bán tăng mạnh dịp tặng quà"), nên mã hàng mới vẫn được hưởng điều chỉnh của nhóm.</p>
            </Article>

            <Article {...a} id="muc-ban" title="Điều chỉnh mức bán"
              quick={<p>Nếu nhiều tuần liền dự báo của một mã hàng đều cao hơn (hoặc thấp hơn) số bán thật vào ngày thường, hệ thống nâng (hoặc hạ) cả mức dự báo của mã hàng đó.</p>}
              formula={<>
                <Formula>{"rᵢ = bán thật ÷ dự báo gốc của tuần i (chỉ ngày thường, còn hàng)\nhệ số = 1 + (trung vị rᵢ − 1) × n ÷ (n + 1)\ndao động ngẫu nhiên: |ln(Σ bán ÷ Σ dự báo)| phải ≥ 2 × √(1,5 ÷ Σ dự báo)"}</Formula>
                <Params label="Tham số điều chỉnh mức bán" rows={[
                  ["Số tuần", "Ít nhất 2, xét tối đa 6 tuần gần nhất, mỗi tuần cách nhau ít nhất 7 ngày"],
                  ["Ngày tính trong tuần", "Không khuyến mãi, không dịp lễ, còn hàng; tuần có dưới 3 ngày như vậy bị bỏ"],
                  ["Cùng chiều", "3 tuần gần nhất (có 2 tuần thì xét cả 2) đều lệch quá 10% về cùng một phía"],
                  ["Bỏ qua nếu", "Hệ số lệch khỏi ×1 dưới 5%"],
                  ["Giới hạn", "×0,7 đến ×1,5"],
                  ["Phiên bản mô hình", "Chỉ tính các tuần do đúng phiên bản mô hình đang dùng dự báo"],
                ]} />
              </>}
            >
              <ul>
                <li>Chỉ so ngày thường (không khuyến mãi, không dịp lễ, còn hàng), để một đợt khuyến mãi bán lệch không kéo theo mọi tuần sau.</li>
                <li>Các tuần gần nhất phải lệch cùng một chiều, và mức lệch lớn hơn dao động ngẫu nhiên của lượng bán đó.</li>
                <li>Luôn so với dự báo gốc, nên khi số bán trở lại như dự báo thì điều chỉnh tự mất.</li>
                <li>Sau khi mô hình được cập nhật, điều chỉnh mức bán tạm dừng cho đến khi mô hình mới có đủ 2 tuần so sánh.</li>
              </ul>
            </Article>

            <Article {...a} id="thu-trong-tuan" title="Thứ trong tuần"
              quick={<p>Sửa khi mô hình phân bổ chưa đúng giữa các thứ, ví dụ cửa hàng bán cuối tuần mạnh hơn mô hình nghĩ. Mỗi thứ có một hệ số, trung bình 7 hệ số bằng ×1.</p>}
              formula={<>
                <Formula>{"Rₜ = tỷ lệ thô của các ngày thứ t\nHₜ = 1 + (Rₜ ÷ trung bình 7 Rₜ − 1) × n ÷ (n + 4)   (n = số tuần có thứ t)\nchuẩn hoá: nhân cả 7 hệ số với cùng một số rồi giữ trong ×0,7–×1,3,\n           chọn số đó sao cho trung bình 7 hệ số đúng bằng 1"}</Formula>
                <Params label="Tham số hệ số thứ trong tuần" rows={[
                  ["Dữ liệu", "Ngày thường của các khối sản phẩm-tuần có ít nhất 5 ngày thường"],
                  ["Cần tối thiểu", "8 tuần và 40 khối sản phẩm-tuần"],
                  ["Mức neo k", "4 tuần"],
                  ["Giới hạn", "×0,7 đến ×1,3 mỗi thứ"],
                  ["Kiểm tra", "Học trên các tuần cũ, thử trên 2 tuần mới nhất, cộng theo ngày của cả cửa hàng"],
                ]} />
              </>}
            >
              <p>Vì trung bình 7 hệ số bằng 1, điều chỉnh này chỉ dời số bán giữa các thứ, không làm tổng tuần tăng hay giảm đáng kể. Điều chỉnh học cho cả cửa hàng và áp vào mọi ngày.</p>
            </Article>

            <Article {...a} id="chu-ky-thang" title="Chu kỳ trong tháng"
              quick={<p>Sửa khi cửa hàng bán mạnh đầu tháng (ngày 1–10), giữa tháng (11–20) hay cuối tháng (21 đến hết tháng) khác với mô hình nghĩ, ví dụ quanh kỳ nhận lương.</p>}
              formula={<>
                <Formula>{"mỗi tháng: tỷ lệ của từng giai đoạn = trung bình các thứ (mỗi thứ nặng như nhau)\n           chia cho trung bình 3 giai đoạn theo số ngày → 3 tỷ lệ, trung bình 1\nhệ số giai đoạn = 1 + (trung vị các tháng − 1) × n ÷ (n + 3)   (n = số tháng)\nchuẩn hoá: giữ trong ×0,8–×1,2, trung bình theo số ngày (10, 10, ~10,4) bằng 1"}</Formula>
                <Params label="Tham số hệ số chu kỳ tháng" rows={[
                  ["Ngày bỏ ra", "Ngày khuyến mãi, dịp lễ, ngày lễ cố định (1/1, 30/4, 1/5, 1/9, 2/9) và ngày đôi (1/1…12/12)"],
                  ["Mức của mã hàng", "Tính theo cả tháng (cần ít nhất 7 ngày), không theo tuần"],
                  ["Tháng hợp lệ", "Ít nhất 5 thứ có ngày thường ở cả 3 giai đoạn; chỉ so trên các thứ đó"],
                  ["Cần tối thiểu", "8 tháng hợp lệ: 6 tháng học, 2 tháng mới nhất để kiểm tra"],
                  ["Mức neo k", "3 tháng"],
                  ["Giới hạn", "×0,8 đến ×1,2"],
                  ["Đo sau", "Hệ số thứ trong tuần (nếu đang dùng)"],
                ]} />
              </>}
            >
              <p>Mỗi tháng là một bằng chứng độc lập, và hệ số lấy trung vị của các tháng để một tháng bất thường không quyết định. Chỉ so các thứ có mặt ở cả ba giai đoạn, nên một giai đoạn có nhiều ngày cuối tuần hơn không bị hiểu nhầm là giai đoạn bán chạy hơn.</p>
            </Article>

            <Article {...a} id="khuyen-mai" title="Khuyến mãi"
              quick={<p>Sửa khi những ngày khuyến mãi của cửa hàng thường bán lệch so với dự báo, kể cả khi mô hình đã tính đến khuyến mãi.</p>}
              formula={<>
                <Formula>{"H = 1 + (R − 1) × n ÷ (n + 3)   (n = số đợt khuyến mãi)\ntheo nhóm hàng: H = H_cửa hàng + (R − H_cửa hàng) × n ÷ (n + 3)"}</Formula>
                <Params label="Tham số hệ số khuyến mãi" rows={[
                  ["Ngày được tính", "Ngày giảm giá theo kế hoạch từ 5% trở lên và chạy đúng kế hoạch (lệch không quá 5 điểm %)"],
                  ["Cần tối thiểu", "3 đợt và 30 ngày-sản phẩm"],
                  ["Mức neo k", "3 đợt"],
                  ["Giới hạn", "×0,5 đến ×2"],
                  ["Kiểm tra", "Học trên các đợt cũ, thử trên các đợt mới nhất đủ 40 ngày-sản phẩm; luôn để lại ít nhất 1 đợt để học"],
                ]} />
              </>}
            >
              <p>Hệ thống chỉ học từ những ngày khuyến mãi đã được lên kế hoạch trước, vì dự báo lúc đó mới biết có khuyến mãi. Mỗi nhóm hàng phản ứng giống nhau có hệ số riêng, và hệ số của nhóm được kéo về hệ số của cả cửa hàng cho tới khi chính nhóm đó đủ bằng chứng.</p>
            </Article>

            <Article {...a} id="dip-le" title="Dịp lễ"
              quick={<p>Sửa khi những ngày quanh dịp lễ (trước và trong dịp, hoặc sau dịp) thường bán lệch dự báo. Mỗi nhóm dịp và mỗi giai đoạn có hệ số riêng.</p>}
              formula={<>
                <Formula>{"H = 1 + (R − 1) × n ÷ (n + 3)   (n = số lần có dịp)"}</Formula>
                <Params label="Tham số hệ số dịp lễ" rows={[
                  ["Cần tối thiểu", "2 lần có dịp và 20 ngày-sản phẩm"],
                  ["Mức neo k", "3 lần"],
                  ["Giới hạn", "×0,5 đến ×2"],
                ]} />
                <div className="bd-table-wrap">
                  <table className="bd-table fg-table">
                    <caption className="sr-only">Số ngày trước, trong và sau từng dịp lễ</caption>
                    <thead><tr><th>Dịp</th><th>Nhóm</th><th>Trước</th><th>Trong</th><th>Sau</th></tr></thead>
                    <tbody>{EVENT_WINDOWS.map(([name, group, pre, during, post]) => <tr key={name}><th scope="row">{name}</th><td>{group}</td><td>{pre}</td><td>{during}</td><td>{post}</td></tr>)}</tbody>
                  </table>
                </div>
                <p>Giai đoạn "trước và trong dịp" gồm các ngày trước cộng các ngày trong dịp; giai đoạn "sau dịp" là các ngày sau.</p>
              </>}
            >
              <p>Các dịp được gom thành bốn nhóm: Tết, dịp tặng quà, ngày hội mua sắm và mùa tựu trường. Một hệ số dịp tặng quà học từ cả 8/3, 20/10, Giáng sinh…, nên có đủ bằng chứng nhanh hơn từng dịp riêng lẻ.</p>
            </Article>

            <Article {...a} id="khuyen-mai-dip-le" title="Khuyến mãi trùng dịp lễ"
              quick={<p>Khi khuyến mãi rơi vào dịp lễ, nhân riêng hệ số khuyến mãi với hệ số dịp có thể chưa đúng. Hệ số này sửa phần còn lệch.</p>}
              formula={<>
                <Formula>{"R = Σ bán thật ÷ Σ dự báo × (thứ × tháng × khuyến mãi × dịp, giữ trong ×0,5–×2)\nH = 1 + (R − 1) × n ÷ (n + 3)"}</Formula>
                <Params label="Tham số hệ số khuyến mãi trùng dịp" rows={[
                  ["Ngày được tính", "Ngày khuyến mãi đúng kế hoạch nằm trong một giai đoạn của dịp"],
                  ["Cần tối thiểu", "2 lần và 20 ngày-sản phẩm"],
                  ["Mức neo k", "3 lần, kéo về ×1 (tức chỉ nhân hai hệ số riêng)"],
                  ["Giới hạn", "×0,5 đến ×2"],
                ]} />
              </>}
            >
              <p>Hai tác động có thể cộng dồn, bão hoà hoặc kích nhau. Khi còn ít bằng chứng, hệ số này gần ×1 và dự báo chỉ nhân hai hệ số riêng.</p>
            </Article>

            <Article {...a} id="dac-diem" title="Lịch sử bán của nhóm hàng"
              quick={<p>Mô tả mỗi nhóm hàng thường bán thế nào vào ngày khuyến mãi hay dịp lễ so với ngày thường. <strong>Chỉ để tham khảo, không cộng vào dự báo.</strong></p>}
              formula={<Params label="Tham số phân loại phản ứng" rows={[
                ["So với", "Ngày thường trong 28 ngày trước và sau mỗi dịp (cần ít nhất 7 ngày)"],
                ["Cần tối thiểu", "2 dịp và đủ lượng bán dự kiến (6 sản phẩm)"],
                ["Co rút", "Cộng 4 sản phẩm \"không đổi\" vào cả hai phía"],
                ["Tăng mạnh / tăng / giảm", "Từ ×1,4 / từ ×1,12 / từ ×0,88 trở xuống"],
                ["Độ chắc", "Chỉ kết luận khi cách ×1 ít nhất 2 sai số chuẩn"],
              ]} />}
            >
              <p>Ví dụ "Khuyến mãi +118%" nghĩa là những ngày khuyến mãi trước đây, hàng cùng loại bán gấp khoảng 2,2 lần ngày thường xung quanh. Con số này dùng để xếp mã hàng vào nhóm khi đo các điều chỉnh khuyến mãi và dịp lễ. Phần thật sự thay đổi dự báo là các điều chỉnh đang dùng.</p>
            </Article>

            {/* ------------------------------------------------------------ 4 */}
            <h2 className="fg-group-title">4. Đánh giá và kiểm chứng</h2>

            <Article {...a} id="sai-so" title="Cách đo sai số"
              quick={<p>Ba con số: <strong>tỷ lệ sai số</strong> (lệch bao nhiêu phần trăm), <strong>sai số trung bình</strong> (lệch bao nhiêu sản phẩm mỗi tuần) và <strong>xu hướng sai lệch</strong> (hay dự báo thừa hay thiếu).</p>}
              formula={<Formula>{"WAPE = Σ |dự báo tuần − bán tuần| ÷ Σ bán tuần\nMAE  = Σ |dự báo tuần − bán tuần| ÷ số tuần\nBias = Σ (dự báo tuần − bán tuần) ÷ Σ bán tuần   (|Bias| < 5%: không nghiêng)"}</Formula>}
            >
              <ul>
                <li>Tỷ lệ sai số so sánh được giữa các mã hàng và các cách dự báo. Mã hàng bán rất ít có thể có tỷ lệ trên 100%.</li>
                <li>Sai số trung bình cho biết mỗi tuần nhập theo dự báo có thể thừa hoặc thiếu khoảng bao nhiêu sản phẩm.</li>
                <li>Xu hướng dương là dự báo thừa (dễ tồn kho), âm là dự báo thiếu (dễ hết hàng).</li>
              </ul>
            </Article>

            <Article {...a} id="kiem-chung" title="Dự báo được kiểm chứng thế nào"
              quick={<p>Mỗi mã hàng được dự báo lại cho các tuần đã qua, chỉ với dữ liệu có trước tuần đó, rồi so với số bán thật.</p>}
            >
              <ul>
                <li>Mỗi mã hàng được <strong>dự báo lại cho 6 tuần đã qua</strong>.</li>
                <li>Ngày hết hàng hoặc chưa rõ tồn kho bị loại khỏi cả dự báo lẫn số bán. Tuần còn dưới 4 ngày dùng được thì bỏ qua.</li>
                <li>Dự báo đang dùng được so với các cách đơn giản (trung bình 28 ngày, trung bình theo thứ, SES, Croston) trên cùng những ngày đó.</li>
                <li>Dự báo đang dùng được chấm với các điều chỉnh của đúng thời điểm mỗi tuần, chỉ học từ những tuần trước đó, nên không tuần nào được chấm bằng điều đã học từ chính nó.</li>
              </ul>
            </Article>

            <Article {...a} id="do-tin-cay" title="Nhãn chất lượng dự báo"
              quick={<p>Nhãn dựa trên kết quả kiểm tra dự báo trên các tuần đã qua: số tuần đã kiểm tra, sai số và xu hướng sai lệch.</p>}
            >
              <ul>
                <li><strong>"Kết quả kiểm tra tốt"</strong>: đã kiểm tra đủ 6 tuần và không có điểm nào cần lưu ý.</li>
                <li><strong>"Cần theo dõi thêm"</strong>: mới kiểm tra dưới 6 tuần, hoặc còn điểm hạn chế khác (ví dụ số bán gần đây tăng giảm thất thường).</li>
                <li><strong>"Cần lưu ý sai lệch"</strong>: dự báo lệch từ 50% trở lên và cao gấp 1,5 lần trở lên mức dao động tự nhiên của số bán; hoặc dự báo lệch về cùng một phía từ 20% trở lên ở ít nhất 3/4 số tuần đã kiểm tra.</li>
                <li><strong>"Chưa đủ dữ liệu"</strong>: có dưới 2 tuần để kiểm tra, hoặc các tuần kiểm tra cộng lại bán chưa tới 10 đơn vị.</li>
              </ul>
              <p>Mặt hàng bán ít thì số bán tự dao động nhiều giữa các tuần: bán khoảng 5 cái mỗi tuần thì riêng phần dao động đã gây sai số khoảng 36%, nên sai số cao chưa hẳn là dự báo kém.</p>
              <p>Các nhãn khác: "Theo số bán gần đây" khi dùng cách tính đơn giản, "Chưa cập nhật" khi dự báo đã cũ.</p>
            </Article>

            {/* ------------------------------------------------------------ 5 */}
            <h2 className="fg-group-title">5. Ứng dụng vào kinh doanh</h2>

            <Article {...a} id="canh-bao" title="Từ dự báo đến cảnh báo hết hàng"
              quick={<p>Hệ thống trừ dần dự báo từng ngày vào tồn kho hiện có, cộng hàng sắp về, để biết ngày nào có thể hết hàng.</p>}
            >
              <p>Cảnh báo sắp hết hàng và đề xuất nhập dùng chính dự báo từng ngày ở trên, đã gồm các điều chỉnh theo cửa hàng. Số lượng đề xuất, ngày nên đặt và các mốc nhận hàng của từng mã hàng nằm trong tab <em>Cảnh báo &amp; xử lý</em>.</p>
              <p>Vì dự báo luôn có sai số, nên xem thêm khoảng có thể bán và nhãn độ tin cậy trước khi quyết định nhập nhiều.</p>
            </Article>

            <Article {...a} id="thuat-ngu" title="Thuật ngữ"
              quick={<p>Giải nghĩa các từ xuất hiện trong phần dự báo và điều chỉnh.</p>}
            >
              <dl className="fg-terms">
                {TERMS.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}
              </dl>
            </Article>
          </article>
        </div>
      </main>
    </AppLayout>
  );
}
