import type { GuideArticle } from "./guide-content";
import { Callout, EVENT_WINDOWS, Formula, Params, Table } from "./guide-parts";

/**
 * The articles written in the guide's second round. Figures mirror abc-ml `serving/engine.py` (EngineConfig, fallback reasons),
 * `features/history_baselines.py` (mean_28, SES, Croston-SBA), `features/level_baselines.py` (weekday reference), abc-backend
 * `forecast-factors.ts` (FACTOR_RULES), `forecast-intervals.ts` (INTERVAL_RULES), `forecast-methods.ts`, `safety-stock.ts`,
 * `replenishment.ts`, `stockout.ts` and `ai-insights/settings.ts`; change them together.
 */

const eventGroup = (group: string, quick: string, note: string, related: string[] = ["dip-le", "khuyen-mai-dip-le"]): GuideArticle => ({
  quick: <p>{quick}</p>,
  body: <>
    <p>{note}</p>
    <Table head={["Dịp", "Trước dịp", "Trong dịp", "Sau dịp"]} label={`Số ngày quanh các dịp thuộc nhóm ${group}`}
      rows={EVENT_WINDOWS.filter((row) => row[1] === group).map(([name, , pre, during, post]) => [name, pre, during, post])} />
    <p>Nhóm này có hai hệ số riêng: một cho giai đoạn <strong>trước và trong dịp</strong> (các ngày trước cộng các ngày trong dịp), một cho giai đoạn <strong>sau dịp</strong>. Mỗi hệ số có trạng thái riêng trong mục Các điều chỉnh hệ thống theo dõi.</p>
    <Callout kind="note" title="Lưu ý">
      <p>Ngày có khuyến mãi nằm trong giai đoạn của dịp không dùng để học hệ số dịp lễ. Những ngày đó được học riêng ở Khuyến mãi trùng dịp lễ.</p>
    </Callout>
  </>,
  formula: <Params label={`Tham số hệ số nhóm ${group}`} rows={[
    ["Cần tối thiểu", "2 lần có dịp và 20 ngày-sản phẩm"],
    ["Mức neo k", "3 lần"],
    ["Giới hạn", "×0,5 đến ×2"],
    ["Phạm vi học", "Nhóm mặt hàng phản ứng giống nhau, kéo về mức của cả cửa hàng khi nhóm còn ít bằng chứng"],
  ]} />,
  related,
});

export const MORE_ARTICLES: Record<string, GuideArticle> = {
  // ------------------------------------------------------------------ Tổng quan
  "quy-trinh-du-bao": {
    quick: <p>Mỗi đêm, hệ thống đi qua sáu bước: thu dữ liệu, chọn cách dự báo, tạo dự báo gốc, điều chỉnh theo cửa hàng, kiểm tra lại các tuần đã qua, rồi dùng kết quả cho cảnh báo và gợi ý nhập hàng.</p>,
    body: <>
      <ol className="fg-steps">
        <li><strong>Thu dữ liệu.</strong> Số bán đến hết hôm trước, tồn kho từng ngày, khuyến mãi đã lên lịch, giá bán và những ngày cửa hàng nghỉ.</li>
        <li><strong>Chọn cách dự báo cho từng mã hàng.</strong> Mã hàng đủ dữ liệu dùng mô hình AI. Mã hàng có quá ít ngày bán bình thường hoặc bán quá chậm dùng trung bình 28 ngày.</li>
        <li><strong>Tạo dự báo gốc và khoảng có thể bán</strong> cho từng ngày trong 28 ngày tới.</li>
        <li><strong>Điều chỉnh theo cửa hàng.</strong> Tự điều chỉnh mức bán của riêng mã hàng, rồi đến các yếu tố của cửa hàng (thứ trong tuần, chu kỳ tháng, khuyến mãi, dịp lễ). Khoảng có thể bán cũng được hiệu chỉnh theo cửa hàng nếu đủ điều kiện.</li>
        <li><strong>Kiểm tra lại.</strong> Dự báo lại 6 tuần đã qua chỉ bằng dữ liệu có trước mỗi tuần, so với số bán thật, rồi gắn nhãn chất lượng dự báo.</li>
        <li><strong>Dùng kết quả.</strong> Trừ dần dự báo vào tồn kho để tìm ngày có thể hết hàng, tính mức tồn kho an toàn và số lượng nên nhập.</li>
      </ol>
      <Callout kind="note" title="Lưu ý">
        <p>Mã hàng dùng trung bình 28 ngày vẫn được tự điều chỉnh mức bán, nhưng không nhận các yếu tố của cửa hàng, vì các yếu tố này được đo trên dự báo của mô hình AI.</p>
      </Callout>
    </>,
    related: ["phuong-phap-thay-the", "dieu-chinh", "quy-trinh-kiem-chung", "canh-bao-het-hang"],
  },

  // ------------------------------------------------------------------ Dự báo
  "trung-binh-28-ngay": {
    quick: <p>Lấy số bán trung bình mỗi ngày trong 28 ngày gần nhất, rồi nhân với số ngày cửa hàng mở trong kỳ dự báo. Đây là cách dự báo dự phòng và là một mốc để so sánh.</p>,
    body: <>
      <h3>Khi nào được dùng thay mô hình AI?</h3>
      <Table head={["Trường hợp", "Điều kiện"]} label="Khi nào dùng trung bình 28 ngày" rows={[
        ["Ít ngày bán bình thường", "Dưới 14 ngày còn hàng và mở cửa trong 56 ngày gần nhất"],
        ["Bán quá chậm", "Trung bình 28 ngày dưới 0,2 sản phẩm mỗi ngày (dưới 1 sản phẩm mỗi 5 ngày)"],
        ["Ngoài lịch hỗ trợ", "Kỳ dự báo nằm ngoài khoảng ngày mà lịch ngày lễ của hệ thống có"],
      ]} />
      <Callout kind="example" title="Ví dụ">
        <p>28 ngày qua bán được 14 cái, tức 0,5 cái mỗi ngày. Kỳ tới có 26 ngày mở cửa nên dự báo là 0,5 × 26 = 13 cái.</p>
      </Callout>
      <p>Cách này không phân biệt thứ trong tuần và vẫn tính cả những ngày có khuyến mãi, nên không thấy được tuần nào bán mạnh hơn.</p>
    </>,
    formula: <>
      <Formula>{"mức mỗi ngày = Σ bán 28 ngày gần nhất ÷ 28\ndự báo kỳ = mức mỗi ngày × số ngày mở cửa trong kỳ"}</Formula>
      <Params label="Tham số trung bình 28 ngày" rows={[
        ["Ngày hết hàng", "Thay bằng số bán trung bình của các ngày còn hàng, nếu có ít nhất 7 ngày còn hàng"],
        ["Ngưỡng bán chậm", "0,2 sản phẩm mỗi ngày"],
        ["Ngưỡng ngày bình thường", "14 ngày trong 56 ngày gần nhất"],
      ]} />
    </>,
    related: ["phuong-phap-thay-the", "so-sanh-phuong-phap"],
  },
  ses: {
    quick: <p>Làm mượt mũ (SES) ước tính mức bán mỗi ngày, trong đó ngày càng gần hiện tại càng có ảnh hưởng lớn. Hệ thống chỉ dùng phương pháp này để so sánh, không dùng để dự báo cho cửa hàng.</p>,
    body: <>
      <p>Mỗi ngày, mức ước tính được cập nhật bằng 30% số bán của ngày đó cộng 70% mức ước tính trước đó. Mức cuối cùng được dùng làm số bán mỗi ngày cho kỳ tới.</p>
      <Callout kind="example" title="Ví dụ">
        <p>Mức ước tính đang là 2 cái mỗi ngày, hôm nay bán 5 cái. Mức mới là 0,3 × 5 + 0,7 × 2 = 2,9 cái.</p>
      </Callout>
      <p>Phương pháp này theo kịp khi mức bán tăng hoặc giảm dần, nhưng cũng dễ bị một ngày bán đột biến kéo lên.</p>
    </>,
    formula: <Formula>{"mức(d) = 0,3 × bán(d) + 0,7 × mức(d − 1)\nmức ban đầu = trung bình 7 ngày bán đầu tiên\nngày hết hàng: thay bằng trung bình các ngày còn hàng (khi có ít nhất 7 ngày)"}</Formula>,
    related: ["so-sanh-phuong-phap", "croston-sba"],
  },
  "croston-sba": {
    quick: <p>Croston-SBA dành cho mặt hàng bán lẻ tẻ, nhiều ngày không bán được cái nào. Hệ thống chỉ dùng phương pháp này để so sánh.</p>,
    body: <>
      <p>Thay vì tính trung bình mọi ngày, phương pháp này ước tính riêng hai con số: <strong>mỗi lần bán được bao nhiêu</strong> và <strong>trung bình bao nhiêu ngày mới có một lần bán</strong>. Mức bán mỗi ngày là con số thứ nhất chia con số thứ hai, nhân thêm 0,95 để hạn chế dự báo quá cao.</p>
      <Callout kind="example" title="Ví dụ">
        <p>Mỗi lần bán khoảng 2 cái, trung bình 4 ngày mới có một lần bán. Mức mỗi ngày là 0,95 × 2 ÷ 4 ≈ 0,48 cái.</p>
      </Callout>
    </>,
    formula: <Formula>{"cỡ = cỡ + 0,1 × (số bán của lần bán − cỡ)\nkhoảng cách = khoảng cách + 0,1 × (số ngày từ lần bán trước − khoảng cách)\nmức mỗi ngày = 0,95 × cỡ ÷ khoảng cách   (chỉ cập nhật vào ngày có bán)"}</Formula>,
    related: ["so-sanh-phuong-phap", "sai-so-hang-ban-it"],
  },
  "muc-ban-ngay-thuong": {
    quick: <p>Mức bán ngày thường là số bán trung bình của từng thứ trong 8 tuần gần nhất, chỉ tính những ngày không khuyến mãi, còn hàng và mở cửa. Đây là đường tham chiếu hiển thị cạnh dự báo.</p>,
    body: <>
      <p>Đường này trả lời câu hỏi: nếu không có gì đặc biệt, mặt hàng thường bán bao nhiêu vào thứ đó? Nhờ vậy có thể thấy dự báo đang cao hơn hay thấp hơn mức thường lệ, và vì sao (khuyến mãi, dịp lễ, điều chỉnh của cửa hàng).</p>
      <p>Mức bán ngày thường cũng là mốc để so sánh các phương pháp dự báo: một phương pháp có ích khi sát thực tế hơn mốc này.</p>
      <Callout kind="example" title="Ví dụ">
        <p>Trong 8 tuần qua có 6 ngày thứ Bảy dùng được, tổng bán 18 cái. Mức chung của mọi ngày là 2 cái. Mức thứ Bảy là (18 + 3 × 2) ÷ (6 + 3) ≈ 2,7 cái.</p>
      </Callout>
      <Callout kind="note" title="Lưu ý">
        <p>Mặt hàng có dưới 14 ngày dùng được trong 8 tuần (mới bán, hoặc khuyến mãi gần như liên tục) chưa có đường này.</p>
      </Callout>
    </>,
    formula: <>
      <Formula>{"mức thứ t = (Σ bán các ngày thứ t + 3 × mức chung) ÷ (số ngày thứ t + 3)\nngày dùng được: giảm giá dưới 5%, còn hàng, cửa hàng mở\nngày cửa hàng nghỉ trong kỳ tới: 0"}</Formula>
      <p>Cộng thêm 3 ngày "bằng mức chung" giúp một thứ có ít ngày không bị một ngày bất thường quyết định.</p>
    </>,
    related: ["so-sanh-phuong-phap", "trung-binh-28-ngay"],
  },

  // ------------------------------------------------------------------ Điều chỉnh: mức bán
  "dieu-kien-muc-ban": {
    quick: <p>Tự điều chỉnh mức bán chỉ được áp dụng khi đạt đủ 4 điều kiện. Hệ thống kiểm tra lần lượt; khi một điều kiện chưa đạt, những điều kiện tiếp theo chưa được xét.</p>,
    body: <>
      <ol className="fg-steps">
        <li><strong>Đủ dữ liệu để đối chiếu.</strong> Cần ít nhất 2 tuần hợp lệ.</li>
        <li><strong>Sai lệch kéo dài về cùng một phía.</strong> Các tuần gần nhất đều phải lệch hơn 10% và cùng cao hơn hoặc cùng thấp hơn dự báo. Xét 3 tuần gần nhất; mới có 2 tuần thì xét cả 2.</li>
        <li><strong>Mức lệch đủ lớn.</strong> Mức lệch chung vượt mức biến động thường gặp của số bán.</li>
        <li><strong>Mức điều chỉnh đủ đáng kể.</strong> Mức điều chỉnh tính được từ 5% trở lên.</li>
      </ol>
      <Callout kind="example" title="Ví dụ">
        <p>3 tuần gần nhất số bán lần lượt cao hơn dự báo 25%, 18% và 30%: điều kiện 2 đạt. Nếu một trong ba tuần chỉ cao hơn 6%, hoặc thấp hơn dự báo, điều kiện 2 chưa đạt và dự báo giữ nguyên mức bán.</p>
      </Callout>
      <p>Kết quả kiểm tra từng điều kiện của mặt hàng đang xem nằm trong thẻ <strong>Tự điều chỉnh mức bán</strong> ở tab Điều chỉnh theo cửa hàng, mục <em>Xem điều kiện tự điều chỉnh mức bán</em>.</p>
    </>,
    formula: <Formula>{"điều kiện 3: |ln(Σ bán ÷ Σ dự báo)| ≥ 2 × √(1,5 ÷ Σ dự báo)\nđiều kiện 4: |1 + (trung vị rᵢ − 1) × n ÷ (n + 1) − 1| ≥ 5%"}</Formula>,
    related: ["muc-ban", "tuan-doi-chieu"],
  },
  "tuan-doi-chieu": {
    quick: <p>Hệ thống so số bán thật với dự báo gốc đã đưa ra khi đó, trên tối đa 6 tuần gần nhất. Chỉ tính những ngày không khuyến mãi, không dịp lễ và còn hàng.</p>,
    body: <>
      <ul>
        <li>Tuần có dưới 3 ngày như vậy không được dùng, nên các tuần có thể không liền nhau.</li>
        <li>Các tuần cách nhau ít nhất 7 ngày, để một ngày không bị tính hai lần.</li>
        <li>Dự báo gốc là dự báo đã đưa ra khi đó, trước khi tự điều chỉnh. Vì luôn so với dự báo gốc, khi số bán trở lại như dự báo thì điều chỉnh tự mất.</li>
        <li>Chỉ tính các tuần do đúng phiên bản mô hình đang dùng dự báo. Sau khi mô hình được cập nhật, cần có lại ít nhất 2 tuần.</li>
        <li>3 tuần gần nhất dùng để xét sai lệch có cùng một phía hay không; mọi tuần đều dùng để tính mức điều chỉnh.</li>
      </ul>
      <p>Các tuần của mặt hàng đang xem nằm trong mục <strong>Kết quả kiểm tra từng tuần</strong>, nút <em>Xem căn cứ</em> của từng tuần.</p>
    </>,
    related: ["muc-ban", "dieu-kien-muc-ban"],
  },

  // ------------------------------------------------------------------ Điều chỉnh: dịp lễ
  "dip-tet": eventGroup("Tết", "Tết có giai đoạn dài nhất: 21 ngày trước, 7 ngày trong và 14 ngày sau dịp. Mỗi năm chỉ có một lần, nên cần ít nhất 2 năm dữ liệu mới đủ để học.", "Trước Tết nhiều mặt hàng có thể bán mạnh, trong Tết cửa hàng có thể nghỉ, sau Tết số bán có thể chậm lại. Hệ thống học riêng giai đoạn trước và trong dịp với giai đoạn sau dịp."),
  "dip-tang-qua": eventGroup("Dịp tặng quà", "Nhóm dịp tặng quà gồm Valentine, 8/3, 20/10, Ngày của Mẹ, 20/11, Trung thu và Giáng sinh. Vì có nhiều dịp trong năm, nhóm này đủ bằng chứng nhanh hơn các nhóm khác.", "Các dịp trong nhóm được học chung một hệ số cho mỗi giai đoạn, vì khách mua quà theo cách giống nhau. Mỗi dịp vẫn có số ngày trước, trong và sau riêng."),
  "ngay-hoi-mua-sam": eventGroup("Ngày hội mua sắm", "Nhóm ngày hội mua sắm gồm các ngày đôi 9/9, 10/10, 11/11, 12/12 và Black Friday. Đây là những ngày khách chờ để mua.", "Khách có thể chờ để mua vào đúng ngày hội. Giai đoạn ngắn nên mỗi lần có dịp chỉ góp vài ngày dữ liệu."),
  "mua-tuu-truong": eventGroup("Mùa tựu trường", "Mùa tựu trường có giai đoạn 14 ngày trước, 1 ngày trong và 5 ngày sau ngày tựu trường. Mỗi năm có một lần.", "Mùa này thường ảnh hưởng nhiều đến hàng cho học sinh, sinh viên. Nhóm mặt hàng không liên quan có thể gần như không thay đổi."),

  // ------------------------------------------------------------------ Điều chỉnh: học và kiểm tra
  "hoc-va-kiem-tra": {
    quick: <p>Mọi điều chỉnh của cửa hàng đều đi qua cùng một quy trình: học từ đúng phạm vi dữ liệu, chỉnh ít khi còn ít bằng chứng, kiểm tra trên dữ liệu giữ riêng, rồi mới được dùng.</p>,
    body: <ol aria-label="Quy trình học và kiểm tra điều chỉnh" className="fg-chain">
      {["Học từ dữ liệu", "Co rút khi ít bằng chứng", "Kiểm tra riêng", "Kiểm tra chung", "Gắn trạng thái"].map((name) => <li key={name}>{name}</li>)}
    </ol>,
  },
  "pham-vi-du-lieu": {
    quick: <p>Mỗi loại điều chỉnh học từ một phạm vi riêng: riêng mặt hàng, cả cửa hàng, hoặc nhóm mặt hàng có phản ứng giống nhau. Phạm vi được chọn sao cho vừa đủ dữ liệu, vừa không lẫn những mặt hàng phản ứng khác nhau.</p>,
    body: <>
      <Table head={["Điều chỉnh", "Phạm vi học", "Lý do"]} label="Phạm vi học của từng điều chỉnh" rows={[
        ["Tự điều chỉnh mức bán", "Riêng mặt hàng", "Mỗi mặt hàng có thể bán chạy hơn hoặc chậm hơn dự báo theo cách riêng"],
        ["Thứ trong tuần, Chu kỳ tháng", "Cả cửa hàng", "Thói quen đi mua sắm của khách là chung cho cả cửa hàng"],
        ["Khuyến mãi, Dịp lễ", "Nhóm mặt hàng phản ứng giống nhau", "Có nhóm bán tăng mạnh dịp tặng quà, có nhóm gần như không đổi"],
        ["Khuyến mãi trùng dịp lễ", "Cả cửa hàng", "Số lần khuyến mãi rơi vào dịp lễ ít, cần gộp để đủ bằng chứng"],
        ["Khoảng có thể bán", "Cả cửa hàng, tách tuần thường và tuần có khuyến mãi hoặc dịp lễ", "Tuần đặc biệt dễ bán vượt khoảng hơn tuần thường"],
      ]} />
      <p>Nhóm mặt hàng được xếp theo <strong>Lịch sử bán của nhóm hàng</strong>: những mặt hàng thường bán tăng mạnh, tăng, không đổi hay giảm vào ngày khuyến mãi hoặc dịp lễ. Khi một nhóm còn ít bằng chứng, hệ số của nhóm được kéo về hệ số của cả cửa hàng. Mặt hàng mới vẫn được hưởng hệ số của nhóm mình.</p>
      <Callout kind="note" title="Lưu ý">
        <p>Bằng chứng được đếm theo số tuần, số tháng hoặc số đợt, không theo số mã hàng. Các mã hàng bán cùng ngày chịu chung một hoàn cảnh (thời tiết, lượng khách), nên cửa hàng có 50 mã hàng không phải đã thấy một đợt khuyến mãi 50 lần.</p>
      </Callout>
    </>,
    related: ["lich-su-nhom-hang", "dieu-chinh-it-du-lieu"],
  },
  "dieu-chinh-it-du-lieu": {
    quick: <p>Khi bằng chứng còn ít, hệ thống chỉ giữ một phần độ lệch đo được và kéo hệ số về gần ×1. Bằng chứng càng nhiều, hệ số càng gần mức đo được. Cách này gọi là co rút.</p>,
    body: <>
      <Formula>{"H = 1 + (R − 1) × n ÷ (n + k)"}</Formula>
      <p>R là mức lệch đo được, n là số bằng chứng (tuần, tháng hoặc đợt), k là mức neo. Khi n = k, hệ số chỉ giữ một nửa độ lệch.</p>
      <Callout kind="example" title="Ví dụ">
        <p>Ngày khuyến mãi bán gấp 1,6 lần dự báo (R = 1,6), mới có 3 đợt khuyến mãi (n = 3, k = 3). Hệ số là 1 + 0,6 × 3 ÷ 6 = ×1,3. Khi có 9 đợt cùng mức lệch, hệ số là 1 + 0,6 × 9 ÷ 12 = ×1,45.</p>
      </Callout>
      <Table head={["Điều chỉnh", "Bằng chứng n", "Mức neo k", "Cần tối thiểu"]} label="Mức neo và yêu cầu tối thiểu của từng điều chỉnh" rows={[
        ["Tự điều chỉnh mức bán", "Tuần", "1", "2 tuần"],
        ["Thứ trong tuần", "Tuần", "4", "8 tuần, 40 lượt mặt hàng-tuần"],
        ["Chu kỳ tháng", "Tháng", "3", "8 tháng hợp lệ"],
        ["Khuyến mãi", "Đợt", "3", "3 đợt, 30 ngày-sản phẩm"],
        ["Dịp lễ", "Lần có dịp", "3", "2 lần, 20 ngày-sản phẩm"],
        ["Khuyến mãi trùng dịp lễ", "Lần", "3", "2 lần, 20 ngày-sản phẩm"],
        ["Khoảng có thể bán", "Mã hàng-tuần", "60", "60 mã hàng-tuần mỗi loại tuần"],
      ]} />
    </>,
    related: ["pham-vi-du-lieu", "kiem-tra-dieu-chinh"],
  },
  "kiem-tra-dieu-chinh": {
    quick: <p>Một điều chỉnh học được chưa dùng ngay. Nó phải làm sai số giảm ít nhất 5% trên dữ liệu mới nhất được giữ riêng, và vẫn giảm ít nhất 5% khi tính chung với các điều chỉnh đang dùng.</p>,
    body: <>
      <h3>Kiểm tra riêng</h3>
      <p>Hệ thống học lại điều chỉnh chỉ từ dữ liệu cũ, rồi thử trên phần mới nhất được giữ riêng. Sai số với điều chỉnh phải thấp hơn sai số khi không có nó ít nhất 5%.</p>
      <Table head={["Điều chỉnh", "Dữ liệu giữ riêng để thử"]} label="Dữ liệu giữ riêng của từng điều chỉnh" rows={[
        ["Thứ trong tuần", "2 tuần gần nhất"],
        ["Chu kỳ tháng", "2 tháng hợp lệ gần nhất"],
        ["Khuyến mãi, Dịp lễ, Khuyến mãi trùng dịp lễ", "Các đợt gần nhất, đủ 40 ngày-sản phẩm; luôn để lại ít nhất 1 đợt để học"],
        ["Khoảng có thể bán", "Khoảng 25% số tuần mới nhất, ít nhất 30 mã hàng-tuần"],
      ]} />
      <h3>Kiểm tra chung</h3>
      <p>Một điều chỉnh có ích khi đứng riêng vẫn có thể trùng với điều chỉnh khác. Vì vậy hệ thống thử thêm nó vào cùng các điều chỉnh đang dùng: tổng sai số vẫn phải giảm ít nhất 5%.</p>
      <Callout kind="example" title="Ví dụ">
        <p>Trên 2 tuần giữ riêng, sai số là 24% khi chưa có hệ số thứ trong tuần và 21,6% khi có. Sai số giảm 10% (tức 2,4 điểm phần trăm), lớn hơn mức yêu cầu 5%: đạt kiểm tra riêng.</p>
      </Callout>
      <Callout kind="note" title="Lưu ý">
        <p>Nếu hệ số chỉ lệch khỏi ×1 dưới 5%, hệ thống không cần kiểm tra mà ghi là Không cần chỉnh.</p>
      </Callout>
    </>,
    formula: <Formula>{"sai số = Σ |bán thật − dự báo| ÷ Σ bán thật\nđạt khi: sai số sau < sai số trước × 0,95\nkhoảng có thể bán: sai số phân vị phải giảm ít nhất 1%"}</Formula>,
    related: ["trang-thai-dieu-chinh", "nguyen-tac-dieu-chinh"],
  },
  "trang-thai-dieu-chinh": {
    quick: <p>Mỗi điều chỉnh luôn ở một trong năm trạng thái. Chỉ điều chỉnh ở trạng thái Đang dùng mới làm thay đổi dự báo, và chỉ vào những ngày nó áp vào.</p>,
    body: <>
      <Table head={["Trạng thái", "Ý nghĩa", "Hệ thống làm gì tiếp"]} label="Năm trạng thái của điều chỉnh" rows={[
        [<span className="fc-factor-state in_use">Đang dùng</span>, "Đã qua cả kiểm tra riêng và kiểm tra chung.", "Áp vào dự báo; đánh giá lại sau mỗi lần phân tích."],
        [<span className="fc-factor-state no_change">Không cần chỉnh</span>, "Đủ dữ liệu, dự báo đã sát: độ lệch dưới 5%.", "Giữ nguyên dự báo; tiếp tục theo dõi."],
        [<span className="fc-factor-state not_helpful">Chưa dùng</span>, "Chỉnh thử không làm dự báo sát hơn đủ mức yêu cầu.", "Không áp vào; thử lại khi có thêm dữ liệu."],
        [<span className="fc-factor-state check">Đang chờ kiểm chứng</span>, "Đủ dữ liệu để học, chưa đủ dữ liệu mới nhất để thử.", "Chờ thêm tuần, tháng hoặc đợt mới."],
        [<span className="fc-factor-state waiting">Đang chờ dữ liệu</span>, "Chưa đủ số tuần, tháng hoặc đợt tối thiểu.", "Chờ thêm dữ liệu."],
      ]} />
      <Callout kind="note" title="Lưu ý">
        <p>Chưa dùng không phải là lỗi. Hệ thống từ chối một điều chỉnh chưa đủ hiệu quả là để dự báo không bị chỉnh sai.</p>
      </Callout>
      <p>Trạng thái của từng điều chỉnh nằm trong mục <strong>Các điều chỉnh hệ thống theo dõi</strong> ở tab Điều chỉnh theo cửa hàng. Bấm vào một thẻ đếm trạng thái để lọc danh sách theo trạng thái đó.</p>
    </>,
    related: ["kiem-tra-dieu-chinh", "nguyen-tac-dieu-chinh"],
  },
  "dieu-chinh-khoang-du-bao": {
    quick: <p>Hệ thống đếm xem số bán thật nằm trong khoảng có thể bán bao nhiêu lần. Nếu lọt khoảng nhiều hay ít hơn mức hứa (khoảng 8 trên 10 lần), khoảng được nới rộng hoặc thu hẹp. Số dự báo ở giữa không đổi.</p>,
    body: <>
      <p>Hiệu chỉnh tách riêng hai loại tuần: <strong>tuần thường</strong> và <strong>tuần có khuyến mãi hoặc dịp lễ</strong>, vì tuần đặc biệt dễ bán vượt khoảng hơn. Mỗi phía của khoảng (cận trên, cận dưới) được kéo xa hoặc gần số dự báo ở giữa theo một hệ số riêng.</p>
      <Callout kind="example" title="Ví dụ">
        <p>Trong các tuần có khuyến mãi, số bán thật vượt cận trên 25% số lần thay vì 10%. Hệ thống nới cận trên ra xa hơn cho đến khi chỉ còn khoảng 10% số lần vượt, rồi thử trên các tuần mới nhất xem khoảng mới có sát hơn không.</p>
      </Callout>
      <p>Điều chỉnh này không làm thay đổi số dự báo, nên không nằm trong chuỗi hệ số của Điều chỉnh dự báo. Trạng thái của nó nằm trong nhóm <strong>Khoảng dự báo</strong> của mục Các điều chỉnh hệ thống theo dõi.</p>
    </>,
    formula: <Params label="Tham số hiệu chỉnh khoảng có thể bán" rows={[
      ["Cần tối thiểu", "60 mã hàng-tuần trọn vẹn cho mỗi loại tuần"],
      ["Co rút", "Mức neo 60 mã hàng-tuần"],
      ["Kiểm tra", "Khoảng 25% số tuần mới nhất, ít nhất 30 mã hàng-tuần"],
      ["Đạt khi", "Sai số phân vị (pinball) giảm ít nhất 1%"],
      ["Bỏ qua nếu", "Mọi hệ số lệch khỏi ×1 dưới 5%"],
      ["Giới hạn", "×0,5 đến ×2,5 khoảng cách tới số dự báo ở giữa"],
    ]} />,
    related: ["khoang-du-bao", "kiem-tra-dieu-chinh"],
  },

  // ------------------------------------------------------------------ Kiểm chứng
  mae: {
    quick: <p>Sai số trung bình (MAE) cho biết mỗi tuần dự báo lệch bao nhiêu sản phẩm, không kể lệch lên hay xuống.</p>,
    body: <>
      <Callout kind="example" title="Ví dụ">
        <p>Ba tuần dự báo 10, 12, 8 cái; bán thật 12, 9, 8 cái. Độ lệch là 2, 3 và 0 cái. MAE = (2 + 3 + 0) ÷ 3 ≈ 1,7 cái mỗi tuần.</p>
      </Callout>
      <p>MAE dễ hiểu khi tính số hàng nhập thừa hoặc thiếu, nhưng không so được giữa mặt hàng bán nhiều và mặt hàng bán ít. Để so sánh, dùng tỷ lệ sai số (WAPE).</p>
    </>,
    formula: <Formula>{"MAE = Σ |dự báo tuần − bán tuần| ÷ số tuần"}</Formula>,
    related: ["wape", "bias"],
  },
  wape: {
    quick: <p>Tỷ lệ sai số (WAPE) là tổng phần dự báo lệch chia cho tổng số bán thật. 20% nghĩa là cứ bán 100 cái thì dự báo lệch khoảng 20 cái.</p>,
    body: <>
      <Callout kind="example" title="Ví dụ">
        <p>Với ba tuần ở bài MAE: tổng độ lệch 5 cái, tổng bán 29 cái. WAPE = 5 ÷ 29 ≈ 17%.</p>
      </Callout>
      <p>WAPE so sánh được giữa các mặt hàng và các phương pháp. Tuần bán nhiều có trọng số lớn hơn tuần bán ít, nên một tuần bán 1 cái mà dự báo 3 cái không làm con số phình lên quá mức.</p>
      <Callout kind="note" title="Lưu ý">
        <p>Mặt hàng bán rất ít có thể có WAPE trên 100%, vì riêng phần dao động ngẫu nhiên đã lớn so với số bán. Xem bài Đánh giá mặt hàng bán ít.</p>
      </Callout>
    </>,
    formula: <Formula>{"WAPE = Σ |dự báo tuần − bán tuần| ÷ Σ bán tuần"}</Formula>,
    related: ["mae", "sai-so-hang-ban-it"],
  },
  bias: {
    quick: <p>Xu hướng sai lệch (Bias) cho biết dự báo hay cao hơn (dương, dự báo thừa) hay thấp hơn (âm, dự báo thiếu) số bán thật.</p>,
    body: <>
      <Callout kind="example" title="Ví dụ">
        <p>Với ba tuần ở bài MAE: (10 − 12) + (12 − 9) + (8 − 8) = +1 cái trên tổng bán 29 cái. Bias ≈ +3%, dưới 5% nên coi như không nghiêng về bên nào.</p>
      </Callout>
      <p>Bias dương kéo dài dễ dẫn tới tồn kho; bias âm kéo dài dễ dẫn tới hết hàng. Khi một mặt hàng lệch về một phía nhiều tuần liền, Tự điều chỉnh mức bán sẽ xem xét nâng hoặc hạ dự báo.</p>
    </>,
    formula: <Formula>{"Bias = Σ (dự báo tuần − bán tuần) ÷ Σ bán tuần   (|Bias| < 5%: không nghiêng)"}</Formula>,
    related: ["mae", "muc-ban"],
  },
  "so-sanh-phuong-phap": {
    quick: <p>Trên cùng những tuần đã qua của cùng những mặt hàng, hệ thống chấm sai số của dự báo đang dùng, mô hình AI gốc và các phương pháp đơn giản, rồi xếp từ sát nhất đến kém nhất.</p>,
    body: <>
      <Table head={["Phương pháp", "Vai trò"]} label="Các phương pháp được so sánh" rows={[
        ["Dự báo đang dùng", "Dự báo cửa hàng nhận được, gồm các điều chỉnh của đúng thời điểm mỗi tuần"],
        ["Mô hình AI gốc", "Dự báo của mô hình trước khi điều chỉnh theo cửa hàng"],
        ["Mức bán ngày thường", "Mốc tham chiếu: trung bình từng thứ của 8 tuần gần nhất"],
        ["Trung bình 28 ngày", "Cách dự phòng khi chưa đủ dữ liệu cho mô hình"],
        ["Làm mượt mũ (SES)", "Mốc cho mặt hàng có mức bán thay đổi dần"],
        ["Croston-SBA", "Mốc cho mặt hàng bán lẻ tẻ"],
      ]} />
      <ul>
        <li>Chỉ tính mặt hàng có ít nhất 2 tuần được kiểm tra và đủ kết quả của mọi phương pháp, để mọi hàng trong bảng dựa trên cùng dữ liệu.</li>
        <li>Sai số được cộng theo số bán: mặt hàng bán nhiều có trọng số lớn hơn mặt hàng bán ít.</li>
        <li>Từng mặt hàng cũng được so với Mức bán ngày thường: chênh dưới 5 điểm phần trăm thì coi là tương đương.</li>
        <li>Bảng chỉ hiện khi có ít nhất 5 mặt hàng, vì với vài mặt hàng kết quả dễ bị một mặt hàng quyết định.</li>
      </ul>
      <p>Bảng nằm trong mục <strong>So sánh các phương pháp dự báo</strong> ở tab Dự báo bán hàng.</p>
    </>,
    related: ["quy-trinh-kiem-chung", "muc-ban-ngay-thuong", "wape"],
  },
  "sai-so-hang-ban-it": {
    quick: <p>Mặt hàng bán ít thì số bán tự dao động nhiều giữa các tuần, nên tỷ lệ sai số cao chưa hẳn là dự báo kém. Bán khoảng 5 cái mỗi tuần thì riêng phần dao động đã gây sai số khoảng 35%.</p>,
    body: <>
      <p>Kể cả khi biết chính xác trung bình mỗi tuần bán bao nhiêu, số bán thật từng tuần vẫn lên xuống ngẫu nhiên. Bảng dưới là sai số tối thiểu mà không cách dự báo nào tránh được, chỉ do dao động ngẫu nhiên:</p>
      <Table head={["Bán trung bình mỗi tuần", "Sai số tối thiểu (WAPE)"]} label="Sai số do dao động ngẫu nhiên theo mức bán" numeric={[1]} rows={[
        ["1 cái", "khoảng 74%"], ["2 cái", "khoảng 54%"], ["5 cái", "khoảng 35%"], ["10 cái", "khoảng 25%"],
        ["20 cái", "khoảng 18%"], ["50 cái", "khoảng 11%"], ["100 cái", "khoảng 8%"],
      ]} />
      <p>Vì vậy, nhãn <strong>Cần lưu ý sai lệch</strong> chỉ gắn khi sai số từ 50% trở lên <em>và</em> cao gấp 1,5 lần trở lên mức dao động tự nhiên này, hoặc khi dự báo lệch về cùng một phía nhiều tuần.</p>
      <Callout kind="note" title="Lưu ý">
        <p>Với mặt hàng bán ít, nên xem khoảng có thể bán và giữ tồn kho an toàn hợp lý thay vì chờ dự báo thật sát.</p>
      </Callout>
    </>,
    formula: <Formula>{"giả định số bán mỗi tuần theo phân phối Poisson với trung bình λ\nsai số tối thiểu = E|X − λ| ÷ λ\nλ lớn: ≈ 0,8 × √λ ÷ λ"}</Formula>,
    related: ["chat-luong-du-bao", "wape", "croston-sba"],
  },

  // ------------------------------------------------------------------ Ứng dụng
  "goi-y-nhap-hang": {
    quick: <p>Hệ thống gợi ý nhập khi tồn kho cộng hàng đang về không đủ cho nhu cầu đến lúc hàng mới về cộng tồn kho an toàn. Số lượng gợi ý đủ dùng tới lần đặt hàng tiếp theo.</p>,
    body: <>
      <h3>Khi nào có gợi ý?</h3>
      <p>Khi tồn kho cộng hàng đang về chạm <strong>điểm đặt hàng</strong> (nhu cầu trong thời gian giao hàng cộng tồn kho an toàn), hoặc khi mặt hàng có nguy cơ hết hàng.</p>
      <h3>Nhập bao nhiêu?</h3>
      <ol className="fg-steps">
        <li><strong>Mức cần có</strong> = nhu cầu dự báo trong một chu kỳ đặt hàng kể từ ngày hàng về + tồn kho an toàn.</li>
        <li><strong>Đã có</strong> = tồn kho dự kiến vào ngày hàng về + hàng đang về trong chu kỳ đó. Lô sẽ hết hạn trước khi bán được không được tính.</li>
        <li><strong>Gợi ý</strong> = mức cần có − đã có, làm tròn lên theo số lượng đặt tối thiểu và bội số của nhà cung cấp.</li>
      </ol>
      <h3>Tồn kho an toàn</h3>
      <p>Phần dự trữ thêm để không hết hàng khi bán nhiều hơn dự báo hoặc hàng về trễ. Mức này tính từ khoảng có thể bán (hoặc độ dao động số bán) của chính mặt hàng, theo <strong>mức phục vụ</strong> cửa hàng chọn (mặc định 90%), và không thấp hơn mức tối thiểu chủ cửa hàng đặt.</p>
      <ul>
        <li>Mặt hàng nhóm A (đóng góp nhiều lợi nhuận nhất) được nâng mức phục vụ lên một bậc; nhóm C hạ một bậc.</li>
        <li>Khi nhà cung cấp đã có từ 5 lần nhận hàng, độ dao động của thời gian giao hàng cũng được cộng vào.</li>
      </ul>
      <Callout kind="example" title="Ví dụ">
        <p>Nhu cầu dự báo trong chu kỳ đặt hàng sau khi hàng về là 30 cái, tồn kho an toàn 8 cái: mức cần có 38 cái. Tồn kho dự kiến vào ngày hàng về là 10 cái, không có hàng đang về: thiếu 28 cái. Nhà cung cấp bán theo bội số 6, nên gợi ý nhập 30 cái.</p>
      </Callout>
    </>,
    formula: <>
      <Formula>{"điểm đặt hàng = nhu cầu trong thời gian giao hàng + tồn kho an toàn\ngợi ý = (nhu cầu chu kỳ đặt hàng sau khi hàng về + tồn kho an toàn) − (tồn kho ngày hàng về + hàng về trong chu kỳ)\ntồn kho an toàn = √(phần nhu cầu² + phần giao trễ²)\nphần giao trễ = z × độ lệch thời gian giao × nhu cầu mỗi ngày"}</Formula>
      <Params label="Tham số gợi ý nhập hàng" rows={[
        ["Mức phục vụ", "80, 85, 90 (mặc định), 95, 97 hoặc 99%"],
        ["Hệ số z", "80%: 0,84 · 85%: 1,04 · 90%: 1,28 · 95%: 1,645 · 97%: 1,88 · 99%: 2,33"],
        ["Nhóm A / B / C", "70% / 20% / 10% lợi nhuận gần đây; cần ít nhất 5 mặt hàng có lãi"],
        ["Đo độ trễ giao hàng", "Từ 5 lần nhận hàng của nhà cung cấp"],
      ]} />
    </>,
    related: ["canh-bao-het-hang", "khoang-du-bao"],
  },
  "su-dung-du-bao": {
    quick: <p>Dự báo là ước lượng nhu cầu, không phải con số chắc chắn. Dùng nó cùng khoảng có thể bán và nhãn chất lượng sẽ giúp quyết định nhập hàng tốt hơn.</p>,
    body: <>
      <h3>Đọc dự báo thế nào?</h3>
      <ul>
        <li><strong>Xem nhãn chất lượng trước.</strong> "Kết quả kiểm tra tốt" thì có thể dựa vào số dự báo; "Cần lưu ý sai lệch" thì nên xem kỹ các tuần đã kiểm tra.</li>
        <li><strong>Xem khoảng có thể bán.</strong> Muốn hạn chế hết hàng thì nhập gần cận trên; muốn hạn chế tồn kho thì nhập gần cận dưới.</li>
        <li><strong>Xem điều chỉnh đang áp dụng.</strong> Tab Điều chỉnh theo cửa hàng cho biết dự báo đã được nâng hoặc hạ vì những yếu tố nào.</li>
      </ul>
      <h3>Giúp dự báo sát hơn</h3>
      <ul>
        <li>Lên lịch khuyến mãi trong hệ thống trước khi chạy. Hệ thống chỉ học và dự báo được những khuyến mãi đã có trong kế hoạch.</li>
        <li>Khai báo ngày cửa hàng nghỉ, để những ngày đó không bị hiểu là bán được 0.</li>
        <li>Ghi nhận đơn bán và nhập kho đầy đủ mỗi ngày. Ngày thiếu dữ liệu làm sai lệch cả số bán lẫn tồn kho.</li>
      </ul>
      <Callout kind="note" title="Lưu ý">
        <p>Hệ thống không biết những gì chưa được nhập vào: đối thủ giảm giá, thời tiết, hay một bài đăng bất ngờ trên mạng xã hội. Khi biết trước những việc này, nên điều chỉnh số nhập theo hiểu biết của mình.</p>
      </Callout>
    </>,
    related: ["chat-luong-du-bao", "khoang-du-bao", "goi-y-nhap-hang"],
  },
};
