import type { ReactNode } from "react";

import { MORE_ARTICLES } from "./guide-content-more";
import { Callout, EVENT_WINDOWS, Formula, Params, Table } from "./guide-parts";

/**
 * What each article of the guide says. `quick` is "Điều cần biết", always shown; `body` explains in words; `formula` holds the
 * formulas and the numbers the code runs with, folded. The figures mirror abc-backend `forecast-factors.ts` (FACTOR_RULES,
 * EVENT_SPECS), `forecast-accuracy.ts` (CORRECTION) and `forecast-behaviour.ts` (BEHAVIOUR_RULES); change them together.
 */
export interface GuideArticle { quick?: ReactNode; body?: ReactNode; formula?: ReactNode; related?: string[] }


const TERMS: Array<[string, string]> = [
  ["Dự báo", "Số lượng khách có thể mua trong những ngày tới nếu cửa hàng có đủ hàng để bán."],
  ["Dự báo gốc (của mô hình)", "Số mô hình AI dự báo, trước khi điều chỉnh theo những gì hệ thống học được từ cửa hàng."],
  ["Khoảng có thể bán", "Số bán thật thường rơi vào khoảng này (khoảng 8 trên 10 lần). Số bán thật vẫn có thể nằm ngoài khoảng."],
  ["Mức bán ngày thường", "Số bán trung bình theo từng thứ của những ngày mở cửa, còn hàng và không giảm giá từ 5% trở lên."],
  ["Yếu tố ảnh hưởng", "Thứ làm dự báo tăng hay giảm mà mô hình tự tính, như khuyến mãi sắp tới hay dịp lễ. Phần trăm là dự báo thay đổi bao nhiêu khi bỏ yếu tố đó ra."],
  ["Điều chỉnh theo cửa hàng", "Phần hệ thống tự sửa thêm sau khi so dự báo trước đây với số bán thật của chính cửa hàng."],
  ["Hệ số", "Con số nhân vào dự báo. ×1,2 là tăng 20% so với trước khi áp hệ số đó; ×1 là không đổi."],
  ["Được sử dụng / áp vào kỳ này", "Một điều chỉnh đã qua kiểm chứng chỉ đổi dự báo vào những ngày nó áp vào. Ví dụ điều chỉnh khuyến mãi đã qua kiểm chứng nhưng 28 ngày tới không có khuyến mãi thì không đổi gì."],
  ["Dữ liệu hợp lệ", "Những ngày, tuần hay đợt đủ điều kiện để học và kiểm tra: còn hàng, cửa hàng mở, đã có dự báo trước đó. Không phải mọi ngày cửa hàng mở đều được tính."],
  ["Tỷ lệ sai số (WAPE)", "Tổng phần dự báo lệch so với số bán thật, chia cho tổng số bán thật. 20% nghĩa là cứ bán 100 cái thì dự báo lệch khoảng 20 cái."],
  ["Mức cải thiện sai số", "Sai số giảm bao nhiêu phần so với trước khi điều chỉnh. Từ 24% xuống 21,6% là giảm 10% (tức 2,4 điểm phần trăm)."],
  ["Sai số trung bình (MAE)", "Trung bình mỗi tuần dự báo lệch bao nhiêu sản phẩm, không kể lệch lên hay xuống."],
  ["Xu hướng sai lệch (Bias)", "Dự báo hay cao hơn (dương, dự báo thừa) hay thấp hơn (âm, dự báo thiếu) số bán thật. Gần 0 là không nghiêng về bên nào."],
  ["Kiểm tra lại (dự báo lùi)", "Dự báo lại các tuần đã qua chỉ với dữ liệu có trước tuần đó, rồi so với số đã bán."],
  ["Co rút", "Khi bằng chứng còn ít, hệ thống chỉ giữ một phần độ lệch đo được, kéo hệ số về gần ×1."],
  ["Trung bình 28 ngày, SES, Croston", "Các cách dự báo đơn giản dùng để so sánh: lấy trung bình gần đây, trung bình có trọng số nghiêng về ngày gần, và cách dành cho hàng bán lẻ tẻ."],
];

/** The order the adjustments apply in, drawn as steps: the shop's factors boxed together under their one limit. */
function AdjustFlow() {
  const step = (title: string, text: string, tone = "") => (
    <li className={`fg-flow-step ${tone}`}><strong>{title}</strong><span>{text}</span></li>
  );
  return (
    <ol aria-label="Thứ tự áp dụng các điều chỉnh" className="fg-flow">
      {step("Dự báo gốc", "Mô hình dự báo số lượng bán từng ngày", "base")}
      {step("1. Tự điều chỉnh mức bán", "Nâng hoặc hạ dự báo theo sai lệch kéo dài của riêng mặt hàng")}
      <li className="fg-flow-step group">
        <strong>2. Yếu tố của cửa hàng</strong>
        <ol className="fg-flow-inner">
          {["Thứ trong tuần", "Chu kỳ tháng", "Khuyến mãi", "Dịp lễ", "Khuyến mãi trùng dịp lễ"].map((name) => <li key={name}>{name}</li>)}
          <li className="limit">Giới hạn chung của nhóm: ×0,5 đến ×2</li>
        </ol>
      </li>
      {step("Dự báo sau điều chỉnh", "Kết quả dùng để hỗ trợ cảnh báo hết hàng và gợi ý nhập hàng", "result")}
    </ol>
  );
}

const BASE_ARTICLES: Record<string, GuideArticle> = {
  // ------------------------------------------------------------------ Tổng quan
  "du-bao-ban-hang": {
    quick: <p>Mỗi đêm, hệ thống ước tính số lượng có thể bán của từng mã hàng cho <strong>từng ngày trong 28 ngày tới</strong>. Đây là nhu cầu nếu có đủ hàng để bán, không phải số chắc chắn bán được.</p>,
    formula: <>
      <Formula>{"dự báo(d) = mô hình(d) × hệ số mức bán × hệ số theo cửa hàng(d)\n\nhệ số theo cửa hàng(d) = thứ × chu kỳ tháng × khuyến mãi × dịp lễ × khuyến mãi trùng dịp\n                        (giữ trong ×0,5 đến ×2)\nhệ số mức bán: ×0,7 đến ×1,5, riêng từng mã hàng"}</Formula>
      <p>Điều chỉnh nào chưa dùng, hoặc không áp vào ngày d, thì bằng ×1. Dự báo được làm lại mỗi đêm từ số bán đến hết hôm trước.</p>
    </>,
    body: <>
      <p>Dự báo đi qua bốn bước:</p>
      <ol>
        <li>Thu số bán đến hết hôm qua, tồn kho, khuyến mãi đã lên lịch, ngày nghỉ và giá bán.</li>
        <li>Mô hình AI ước tính số bán từng ngày (tab <em>Dự báo bán hàng</em>).</li>
        <li>Hệ thống điều chỉnh theo những gì học được từ chính cửa hàng (tab <em>Điều chỉnh theo cửa hàng</em>).</li>
        <li>Dự báo được dùng để tính ngày có thể hết hàng và đề xuất nhập (tab <em>Cảnh báo &amp; xử lý</em>).</li>
      </ol>
    </>,
  },
  "kha-nang-va-gioi-han": {
    quick: <p>Dự báo giúp ước lượng nhu cầu để nhập hàng hợp lý, nhưng <strong>không thể chính xác tuyệt đối</strong>. Vì vậy luôn có khoảng có thể bán đi kèm.</p>,
    body: <ul>
      <li>Với mã hàng bán vài cái mỗi ngày, phần lớn sai số đến từ dao động ngẫu nhiên mà không cách nào đoán được.</li>
      <li>Dự báo theo từng mã hàng (từng màu, từng size), nên số nhỏ và dao động mạnh hơn dự báo theo cả sản phẩm.</li>
      <li>Hệ thống chỉ biết những gì đã nhập vào: không biết đối thủ giảm giá, thời tiết hay một bài đăng bất ngờ trên mạng xã hội.</li>
      <li>Điều chỉnh theo cửa hàng cần thời gian: 8 tuần cho thứ trong tuần, vài đợt cho khuyến mãi, khoảng 8 tháng hợp lệ cho chu kỳ tháng.</li>
      <li>Ngày cửa hàng mở nhưng không ghi nhận đơn nào được hiểu là bán được 0. Nếu máy bán hàng ngừng ghi nhận vài ngày, độ lệch đo được sẽ cao hơn thực tế.</li>
      <li>Mã hàng dùng cách tính đơn giản không có phần tăng giảm theo thứ, khuyến mãi hay dịp lễ.</li>
    </ul>,
  },

  // ------------------------------------------------------------------ Dự báo
  "mo-hinh-ai": {
    quick: <p>Mô hình AI (LightGBM) học cách số bán thay đổi theo ngày trong tuần, khuyến mãi, dịp lễ, giá bán và số bán gần đây, rồi ước tính số bán từng ngày.</p>,
    formula: <Params label="Thông số của mô hình dự báo" rows={[
      ["Loại mô hình", "LightGBM: nhiều cây quyết định cộng dồn (gradient boosting)"],
      ["Mục tiêu", "Số bán từng ngày của một mã hàng, cho 28 ngày tới"],
      ["Lịch sử gửi vào", "Tối đa 400 ngày gần nhất của mã hàng"],
      ["Ngày bỏ qua khi học", "Ngày hết hàng, ngày cửa hàng nghỉ"],
      ["Phiên bản", "Ghi ở phần thông tin kỹ thuật cuối tab Dự báo bán hàng"],
    ]} />,
    body: <p>Mỗi cây quyết định chia theo điều kiện, ví dụ "giảm từ 15% trở lên <em>và</em> còn 2 ngày tới 11/11". Mô hình không dùng một công thức cố định kiểu "mức nền cộng phần tăng", nên học được các tác động chồng lên nhau.</p>,
    related: ["du-lieu-dau-vao", "yeu-to-anh-huong"],
  },
  "du-lieu-dau-vao": {
    body: <>
      <p>Mô hình đọc:</p>
      <ul>
        <li>Số bán gần đây và cùng kỳ năm trước, bỏ những ngày hết hàng.</li>
        <li>Thứ trong tuần, ngày trong tháng, ngày nghỉ lễ, kỳ nhận lương.</li>
        <li>Khuyến mãi đã lên kế hoạch và mức giảm của từng ngày.</li>
        <li>Các dịp lễ và ngày hội mua sắm: Tết, 8/3, 20/10, 20/11, Giáng sinh, 11/11, 12/12, Black Friday, mùa tựu trường…</li>
        <li>Ngày cửa hàng nghỉ đã khai báo.</li>
        <li>Giá bán hiện tại so với 28 và 56 ngày trước, lần đổi giá gần nhất. Giá bán là dữ liệu đầu vào của mô hình, không phải một điều chỉnh theo cửa hàng.</li>
      </ul>
    </>,
    related: ["mo-hinh-ai"],
  },
  "yeu-to-anh-huong": {
    quick: <p>Mức ảnh hưởng cho biết dự báo thay đổi bao nhiêu khi hệ thống tính lại mà bỏ đi một yếu tố trong kỳ: khuyến mãi, dịp lễ hoặc đổi giá bán. Đây là phần ước tính riêng của từng yếu tố, không phải lượng bán tăng thêm và không giải thích toàn bộ dự báo.</p>,
    formula: <>
      <Params label="Cách tính từng mức ảnh hưởng" rows={[
        ["Khuyến mãi", "Phần ảnh hưởng của khuyến mãi trên tổng 14 ngày đầu, so với phần còn lại của dự báo 14 ngày đó"],
        ["Dịp lễ", "Phần ảnh hưởng chung của thông tin các dịp lễ trong và gần kỳ trên tổng 28 ngày, so với phần còn lại; không tách riêng từng dịp"],
        ["Đổi giá bán", "Tổng 14 ngày đầu so với dự báo tính như khi giá bán không thay đổi"],
        ["Lịch nghỉ", "Chưa tách được mức ảnh hưởng riêng: phép so sánh hiện có còn gồm cả điều chỉnh theo ngày của cửa hàng, nên chỉ ghi số ngày nghỉ bản dự báo đã ghi nhận"],
        ["Dưới 3%", "Phần tổng quan chỉ ghi ảnh hưởng nhỏ; giá trị cụ thể ở phần căn cứ"],
      ]} />
    </>,
    body: <>
      <p>Các mức ảnh hưởng được tính trên dự báo đã áp dụng điều chỉnh theo ngày của cửa hàng (thứ trong tuần, khuyến mãi, dịp lễ). Khi tính phần của dịp lễ hoặc khuyến mãi, điều chỉnh tương ứng của cửa hàng cũng được bỏ ra cùng. Tự điều chỉnh mức bán nhân đều mọi ngày nên không làm thay đổi các tỷ lệ này.</p>
      <p>Khi khuyến mãi trùng những ngày dịp lễ, hai yếu tố cùng tạo ra một phần thay đổi. Hệ thống chia phần chung đó cho từng yếu tố theo ước tính (trung bình của hai thứ tự bỏ yếu tố), nên phần của mỗi yếu tố là phần được phân bổ, không phải chênh lệch khi chỉ bỏ riêng yếu tố đó.</p>
      <p>Khuyến mãi và đổi giá được tính trên 14 ngày đầu, dịp lễ trên 28 ngày. Vì khác kỳ và có phần tác động chồng lên nhau, các phần trăm không cộng trực tiếp với nhau, cũng không quy cho riêng một ngày.</p>
      <p>Khuyến mãi hoặc đổi giá chỉ diễn ra sau 14 ngày đầu chưa có mức ảnh hưởng riêng. Phương pháp trung bình 28 ngày không tính mức ảnh hưởng của các yếu tố.</p>
      <p>Lịch nghỉ trong cài đặt là lịch hiện tại, không lưu kèm từng bản dự báo. Vì vậy phần dự báo chỉ ghi lịch nghỉ hiện được khai báo; khi bản dự báo ghi nhận số ngày nghỉ khác, hoặc được lập khi chưa có ngày nghỉ nào, phần dự báo nói rõ điều đó. Kỳ dự báo đã kết thúc không được gán lịch nghỉ hiện tại.</p>
      <p>Số "dự kiến bán" của một ngày đi kèm yếu tố là dự báo của chính ngày đó sau khi đã tính chung mọi yếu tố và điều chỉnh, không phải lượng tăng thêm do yếu tố đó.</p>
    </>,
  },
  "lich-su-nhom-hang": {
    quick: <p>Hệ thống so sánh số bán trong những ngày có khuyến mãi hoặc dịp lễ với mức bán ước tính của ngày thường xung quanh thời điểm đó. Khi dữ liệu của riêng mặt hàng chưa đủ, hệ thống có thể tham khảo các mặt hàng cùng loại trong cửa hàng. <strong>Các mức thay đổi này không được cộng trực tiếp vào dự báo.</strong></p>,
    body: <>
      <ol>
        <li><strong>Chọn ngày có yếu tố:</strong> xác định ngày khuyến mãi hoặc ngày trước và trong dịp lễ.</li>
        <li><strong>Chọn ngày thường:</strong> lấy những ngày hợp lệ trong khoảng 28 ngày trước và 28 ngày sau mỗi dịp: không có khuyến mãi giảm giá từ 5% trở lên, không thuộc các ngày trước, trong hoặc sau dịp lễ, còn hàng và mở cửa.</li>
        <li><strong>Ước tính mức bán ngày thường:</strong> tính đến thói quen mua theo từng thứ của mặt hàng.</li>
        <li><strong>So sánh mức bán:</strong> tính tỷ lệ tăng hoặc giảm giữa hai nhóm ngày.</li>
        <li><strong>Kiểm tra dữ liệu:</strong> chỉ kết luận đặc điểm khi đủ số lần quan sát, mức bán và điều kiện về độ chắc chắn.</li>
        <li><strong>Tham khảo danh mục:</strong> nếu riêng mặt hàng chưa đủ căn cứ, sử dụng lịch sử danh mục phù hợp theo điều kiện hiện tại. Khi cả hai đều chưa đủ căn cứ, hệ thống không kết luận đặc điểm cho dịp đó.</li>
      </ol>
      <Formula>{"r = (Số bán thực tế trong các ngày có yếu tố + 4) ÷ (Số bán ước tính theo ngày thường + 4)\nMức thay đổi ước tính = (r − 1) × 100%"}</Formula>
      <Callout kind="example" title="Ví dụ minh họa">
        <p>Mức bán ngày thường ước tính là 6 cái, số bán trong dịp là 10 cái: r = (10 + 4) ÷ (6 + 4) = 1,4. Hệ thống ước tính mức bán tăng 40%.</p>
      </Callout>
      <p>Phần cộng thêm 4 giúp hạn chế việc kết luận mức tăng hoặc giảm quá lớn khi số bán còn ít.</p>
      <p>Hệ thống chỉ kết luận đặc điểm bán hàng khi có đủ dữ liệu và mức thay đổi được xác định với đủ căn cứ. Các ngưỡng phân loại và điều kiện về độ chắc chắn là quy tắc nội bộ để quyết định có kết luận hay không, không phải xác suất tin cậy của từng kết luận.</p>
      <p>Hệ thống xét tối đa 730 ngày lịch sử gần nhất; mặt hàng mới có thể có ít ngày hơn. Các điều chỉnh của cửa hàng được học trong phạm vi tối đa 182 ngày.</p>
      <Callout kind="note" title="Khác với điều chỉnh dự báo">
        <p>Đặc điểm bán hàng so sánh mức bán trong lịch sử với ngày thường. Điều chỉnh của cửa hàng được tính để sửa phần sai lệch của dự báo. Hai mức có mốc so sánh khác nhau nên có thể cùng chiều hoặc ngược chiều.</p>
        <p>Hệ thống dùng đặc điểm bán hàng để xếp các mặt hàng có phản ứng tương đồng vào cùng nhóm khi học các điều chỉnh khuyến mãi và dịp lễ. Khi nhóm chưa có đủ kết quả riêng, hệ thống dùng kết quả của cả cửa hàng. Trạng thái và mức của từng điều chỉnh xem tại mục Các điều chỉnh hệ thống theo dõi.</p>
      </Callout>
    </>,
    formula: <Params label="Điều kiện xác định đặc điểm bán hàng" rows={[
      ["Ngày khuyến mãi", "Giảm giá từ 5%, không trùng các ngày trước, trong hoặc sau dịp lễ, còn hàng và mở cửa"],
      ["Ngày của dịp lễ", "Trước và trong dịp, không có khuyến mãi giảm giá từ 5% trở lên, còn hàng và mở cửa; không tính các ngày sau dịp"],
      ["Ngày thường", "Trong 28 ngày trước và sau mỗi dịp, không có khuyến mãi giảm giá từ 5% trở lên, không thuộc các ngày trước, trong hoặc sau dịp lễ, còn hàng và mở cửa; cần ít nhất 7 ngày"],
      ["Phạm vi lịch sử", "Tối đa 730 ngày gần nhất"],
      ["Cần tối thiểu", "Có ít nhất 2 dịp được ghi nhận. Tổng số bán ước tính theo ngày thường trong các ngày có yếu tố được xét phải đạt ít nhất 6 đơn vị hàng"],
      ["Tăng mạnh / tăng / giảm", "r từ 1,4 / từ 1,12 / từ 0,88 trở xuống; còn lại là gần như không đổi"],
      ["Độ chắc chắn", "Tăng hoặc giảm: r cách 1 hơn 2 sai số chuẩn. Gần như không đổi: sai số chuẩn không quá 0,15. Đây là quy tắc nội bộ, không phải mức tin cậy theo xác suất"],
      ["Tham khảo danh mục", "Xét từ danh mục gần nhất: danh mục có ít nhất 2 mặt hàng có dịp được ghi nhận, và số bán gộp của danh mục kết luận được đặc điểm"],
      ["Mức đồng thuận", "Những mặt hàng có phản ứng tương đồng phải chiếm ít nhất 70% tổng số bán ước tính của danh mục (tính theo số bán, không theo số mặt hàng)"],
      ["Phù hợp với mặt hàng", "Số bán riêng của mặt hàng không lệch rõ sang hướng khác (trong phạm vi 1 sai số chuẩn)"],
    ]} />,
    related: ["yeu-to-cua-hang", "pham-vi-du-lieu"],
  },
  "phuong-phap-thay-the": {
    quick: <p>Khi số liệu của một mã hàng chưa đủ cho mô hình AI, hệ thống dùng <strong>mức bán trung bình 28 ngày gần nhất</strong> và ghi rõ lý do trong tab dự báo.</p>,
    body: <>
      <ul>
        <li>Có nhiều ngày hết hàng hoặc nghỉ bán gần đây nên số liệu chưa ổn định.</li>
        <li>Mã hàng bán rất chậm (dưới 1 sản phẩm mỗi 5 ngày).</li>
        <li>Kỳ dự báo nằm ngoài lịch ngày lễ mà hệ thống hỗ trợ.</li>
        <li>Trên các tuần gần đây của mã hàng, mức bán trung bình có sai số thấp hơn mô hình AI.</li>
      </ul>
      <p>Cách tính đơn giản không có phần tăng giảm theo thứ, khuyến mãi hay dịp lễ, nên các điều chỉnh theo cửa hàng cũng không áp vào.</p>
    </>,
  },
  "khoang-du-bao": {
    quick: <p>Khoảng mà số bán thật nhiều khả năng rơi vào, <strong>khoảng 8 trên 10 lần</strong>. Độ rộng của khoảng cho biết số bán có thể dao động nhiều hay ít, không cho biết dự báo tốt hay kém: mặt hàng bán thất thường thường có khoảng rộng hơn. Mức độ đáng tin của dự báo xem ở phần Chất lượng dự báo, dựa trên kết quả kiểm tra với số bán thực tế.</p>,
    formula: <>
      <Formula>{"cận dưới = mức mà 10% khả năng bán thấp hơn (phân vị 10)\ncận trên = mức mà 10% khả năng bán cao hơn (phân vị 90)"}</Formula>
      <p>Hiệu chỉnh theo cửa hàng: cận trên và cận dưới được nới rộng hoặc thu hẹp bằng một hệ số riêng cho tuần thường và cho tuần có khuyến mãi hoặc dịp lễ. Hiệu chỉnh chỉ dùng khi có đủ số tuần trọn vẹn (mặc định 60 tuần) và thử trên các tuần gần nhất cho thấy khoảng sát với thực tế hơn.</p>
    </>,
    body: <p>Dự báo và khoảng dự báo giả định cửa hàng có đủ hàng để bán; số bán thực tế vẫn có thể nằm ngoài khoảng này. Muốn hạn chế hết hàng thì nhập gần cận trên; muốn hạn chế tồn kho thì nhập gần cận dưới. Con số 8 trên 10 nói về độ rộng của khoảng, không phải khả năng bán được đúng số dự báo.</p>,
  },

  // ------------------------------------------------------------------ Điều chỉnh
  "dieu-chinh": {
    quick: <p>Hệ thống sử dụng dữ liệu bán hàng của cửa hàng để xử lý những sai lệch mà dự báo gốc chưa nắm bắt được.</p>,
    body: <>
      <div className="fg-pair">
        <section><h4>Tự điều chỉnh mức bán</h4><p>Điều chỉnh riêng cho từng mặt hàng khi dự báo liên tục cao hơn hoặc thấp hơn số bán thực tế.</p></section>
        <section><h4>Yếu tố của cửa hàng</h4><p>Điều chỉnh theo thói quen mua hàng, khuyến mãi, dịp lễ và chu kỳ tháng.</p></section>
      </div>
      <h3>Thứ tự áp dụng</h3>
      <AdjustFlow />
      <p>Ví dụ, một mặt hàng thường xuyên bán nhiều hơn dự báo thì phần chênh lệch chung cần được xử lý ở Tự điều chỉnh mức bán. Khi học ảnh hưởng của khuyến mãi, hệ thống cần loại ảnh hưởng của những yếu tố đã xét trước để tránh tính trùng.</p>
      <h3>Ví dụ tính từng bước</h3>
      <Callout kind="example" title="Ví dụ">
        <p>Giả sử một ngày có dự báo gốc là <strong>2 cái</strong>, có cả khuyến mãi và dịp lễ. Các hệ số dưới đây là số liệu minh họa.</p>
        <Table head={["Bước", "Kết quả"]} label="Dự báo gốc và tự điều chỉnh mức bán" numeric={[1]} rows={[
          ["Dự báo gốc", "2 cái"], ["Tự điều chỉnh mức bán: tăng 20% (×1,2)", "2,4 cái"],
        ]} />
        <p><strong>Kết hợp các yếu tố của cửa hàng</strong></p>
        <Table head={["Yếu tố", "Mức điều chỉnh", "Kết hợp đến bước này"]} label="Kết hợp các yếu tố của cửa hàng" numeric={[1, 2]} rows={[
          ["Thứ trong tuần", "×1,10", "×1,10"], ["Chu kỳ tháng", "×1,05", "×1,155"], ["Khuyến mãi", "×1,50", "×1,733"],
          ["Dịp lễ", "×1,30", "×2,252"], ["Khuyến mãi trùng dịp lễ", "×1,10", "×2,477"],
        ]} total={["Sau khi giới hạn", "—", "×2"]} />
        <p className="fg-result"><strong>Dự báo sau điều chỉnh: 4,8 cái</strong><span>2,4 cái × 2</span></p>
      </Callout>
      <p>Giới hạn ×2 chỉ áp dụng cho nhóm Yếu tố của cửa hàng, không bao gồm Tự điều chỉnh mức bán.</p>
      <Callout kind="note" title="Lưu ý">
        <p>Cách viết quen thuộc trên giao diện <strong>Điều chỉnh dự báo = Tự điều chỉnh mức bán + Yếu tố của cửa hàng</strong> là cách phân chia hai nhóm điều chỉnh để người dùng hiểu về mặt nghiệp vụ, không phải công thức cộng các hệ số.</p>
        <p>Điều chỉnh Khoảng có thể bán cũng được trình bày riêng, vì nó thay đổi khoảng dự báo chứ không phải là một yếu tố tăng giảm dự báo số lượng.</p>
      </Callout>
    </>,
    formula: <>
      <Formula>{"F(d) = F gốc(d) × H mức bán × H cửa hàng(d)\n\nH cửa hàng(d) = min(2; max(0,5; P(d)))\n\nP(d) = H thứ × H tháng × H KM × H lễ × H KM-lễ"}</Formula>
      <p>Những yếu tố không áp dụng vào ngày tương ứng được tính bằng 1.</p>
    </>,
  },
  "nguyen-tac-dieu-chinh": {
    quick: <p>Mô hình học từ dữ liệu chung nên chưa biết thói quen riêng của cửa hàng bạn. Hệ thống so dự báo trước đây với số bán thật để <strong>sửa phần còn lệch</strong>, và chỉ sửa khi đủ bằng chứng.</p>,
    formula: <>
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
        ["Mức giảm sai số yêu cầu", "Hơn 5% (tương đối), cả khi kiểm tra riêng và khi tính chung"],
        ["Dữ liệu kiểm tra tối thiểu", "40 ngày-sản phẩm"],
        ["Thứ tự xét", "Thứ → chu kỳ tháng → khuyến mãi → dịp lễ → khuyến mãi trùng dịp"],
        ["Tích các hệ số một ngày", "×0,5 đến ×2"],
      ]} />
    </>,
    body: <>
      <p>Các điều chỉnh <strong>không thay mô hình</strong> đoán khuyến mãi hay dịp lễ; chúng chỉ sửa phần mô hình còn đoán lệch ở cửa hàng này. Mọi điều chỉnh đều theo ba nguyên tắc:</p>
      <ol>
        <li><strong>Ít bằng chứng thì chỉnh ít.</strong> Bằng chứng được đếm theo số tuần hoặc số đợt, không theo số mã hàng, vì các mã hàng bán cùng ngày chịu chung một hoàn cảnh.</li>
        <li><strong>Phải qua hai lần kiểm tra.</strong> Điều chỉnh học từ dữ liệu cũ, rồi thử trên những tuần, tháng hoặc đợt mới nhất. Nó chỉ đủ điều kiện sử dụng khi làm sai số giảm hơn 5% trên dữ liệu được giữ riêng để kiểm chứng, và vẫn giảm hơn 5% khi tính chung với các điều chỉnh đã được chọn trước nó.</li>
        <li><strong>Có giới hạn</strong> để không chỉnh quá tay.</li>
      </ol>
      <p>Mỗi điều chỉnh có một trong các trạng thái:</p>
      <ul className="fg-states">
        <li><span className="fc-factor-state in_use">Đủ điều kiện sử dụng</span> đã qua cả hai lần kiểm tra. Riêng tự điều chỉnh mức bán: đã đủ điều kiện theo đối chiếu số bán của chính mặt hàng.</li>
        <li><span className="fc-factor-state no_change">Không cần chỉnh</span> mức cần điều chỉnh dưới 5%, nên giữ nguyên dự báo.</li>
        <li><span className="fc-factor-state not_helpful">Chưa sử dụng</span> chỉnh thử không làm sai số giảm đủ mức yêu cầu, hoặc không đạt khi tính chung với các điều chỉnh đã được chọn. Tự điều chỉnh mức bán hiện <em>Chưa áp dụng</em> khi sai lệch giữa các tuần chưa đủ nhất quán.</li>
        <li><span className="fc-factor-state check">Chờ kiểm chứng</span> đã đủ dữ liệu để học, nhưng chưa đủ dữ liệu được giữ riêng để kiểm chứng.</li>
        <li><span className="fc-factor-state waiting">Chờ dữ liệu</span> chưa đủ số tuần, số tháng, số đợt hoặc số dịp để học.</li>
        <li><span className="fc-factor-state none">Chưa xác định</span> kết quả đang xem chưa có thông tin để xác định trạng thái.</li>
      </ul>
      <p><strong>Đủ điều kiện sử dụng chưa chắc đã áp vào kỳ dự báo đang xem.</strong> Điều chỉnh khuyến mãi chỉ áp vào ngày có khuyến mãi, điều chỉnh dịp lễ chỉ áp vào những ngày quanh dịp. Dòng đầu của mục Các điều chỉnh hệ thống theo dõi, và dòng "Đang áp dụng trong kỳ" ở từng yếu tố, cho biết điều chỉnh có áp vào dự báo của mặt hàng đang xem hay không, đọc từ chính bản dự báo đó.</p>
      <p><strong>Cách đọc kết quả kiểm chứng.</strong> Mỗi điều chỉnh được thử hai lần trên dữ liệu giữ riêng: <em>thử riêng</em> so dự báo trước và sau khi thêm chỉ điều chỉnh đó; <em>thử khi thêm vào các điều chỉnh đã chọn</em> so dự báo đã có các điều chỉnh được chọn trước nó với dự báo có thêm nó. Hai phép thử có mức "trước" khác nhau nên không so trực tiếp với nhau. "Giảm tương đối 4%" nghĩa là sai số giảm 4% so với chính nó, ví dụ 35,3% xuống 33,9%, không phải giảm 4 điểm phần trăm.</p>
      <p>Một <strong>lượt mặt hàng-ngày</strong> (hoặc mặt hàng-tuần) là một mặt hàng được ghi nhận trong một ngày (hoặc một tuần) đủ điều kiện; đây không phải số mặt hàng hay số ngày trên lịch. Ví dụ 5 mặt hàng trong 8 tuần tạo ra tối đa 40 lượt mặt hàng-tuần.</p>
      <p>Các mức ở mục này là <strong>điều chỉnh bổ sung</strong> để sửa phần dự báo còn lệch, không phải toàn bộ tác động của yếu tố lên số bán, và cũng không phải mức bán thường thấy trong mục Đặc điểm bán hàng trong lịch sử. Một yếu tố không cần điều chỉnh bổ sung, hoặc "Không áp dụng trong bản dự báo đang xem", chỉ có nghĩa là dự báo không được nhân thêm mức điều chỉnh của yếu tố đó; không có nghĩa là yếu tố đó (ví dụ dịp Tết) không ảnh hưởng đến dự báo.</p>
      <p>Kết quả kiểm chứng của mỗi điều chỉnh được tính trên <strong>phạm vi học</strong> của yếu tố đó (cả cửa hàng hoặc nhóm mặt hàng cùng loại), nên khác với kết quả kiểm tra từng tuần của riêng mặt hàng đang xem.</p>
      <p>Khi bản dự báo đang xem được lập từ một bản đo trước, một điều chỉnh có thể hiện cả <em>Đánh giá hiện tại</em> (kết quả của bản đo mới nhất) và <em>Bản dự báo đang xem</em> (điều chỉnh bản dự báo đó đã dùng). Hai thông tin thuộc hai lần đánh giá khác nhau nên có thể khác nhau.</p>
      <Callout kind="note" title="Tên trạng thái trên trang Gợi ý nhập hàng">
        <Table head={["Tab Điều chỉnh theo cửa hàng", "Trang Gợi ý nhập hàng"]} label="Tên trạng thái tương ứng" rows={[
          ["Đủ điều kiện sử dụng", "Đang dùng"],
          ["Không cần chỉnh", "Không cần chỉnh"],
          ["Chưa sử dụng", "Chưa dùng"],
          ["Chờ dữ liệu", "Đang chờ dữ liệu"],
          ["Chờ kiểm chứng", "Đang chờ kiểm chứng"],
        ]} />
      </Callout>
      <p>Điều chỉnh khuyến mãi và dịp lễ được đo theo nhóm mã hàng phản ứng giống nhau (ví dụ "các sản phẩm bán tăng mạnh dịp tặng quà"), nên mã hàng mới vẫn được hưởng điều chỉnh của nhóm.</p>
    </>,
  },
  "muc-ban": {
    quick: <p>Nếu nhiều tuần liền dự báo của một mã hàng đều cao hơn (hoặc thấp hơn) số bán thật vào ngày thường, hệ thống nâng (hoặc hạ) cả mức dự báo của mã hàng đó.</p>,
    formula: <>
      <Formula>{"rᵢ = bán thật ÷ dự báo gốc của tuần i (chỉ ngày thường, còn hàng)\nhệ số = 1 + (trung vị rᵢ − 1) × n ÷ (n + 1)\ndao động ngẫu nhiên: |ln(Σ bán ÷ Σ dự báo)| phải ≥ 2 × √(1,5 ÷ Σ dự báo)"}</Formula>
      <Params label="Tham số điều chỉnh mức bán" rows={[
        ["Số tuần", "Ít nhất 2, xét tối đa 6 tuần gần nhất, mỗi tuần cách nhau ít nhất 7 ngày"],
        ["Ngày tính trong tuần", "Không khuyến mãi, không dịp lễ, còn hàng; tuần có dưới 3 ngày như vậy bị bỏ"],
        ["Cùng chiều", "3 tuần gần nhất (có 2 tuần thì xét cả 2) đều lệch quá 10% về cùng một phía"],
        ["Bỏ qua nếu", "Hệ số lệch khỏi ×1 dưới 5%"],
        ["Giới hạn", "×0,7 đến ×1,5"],
        ["Phiên bản mô hình", "Chỉ tính các tuần do đúng phiên bản mô hình đang dùng dự báo"],
      ]} />
    </>,
    body: <ul>
      <li>Chỉ so ngày thường (không khuyến mãi, không dịp lễ, còn hàng), để một đợt khuyến mãi bán lệch không kéo theo mọi tuần sau.</li>
      <li>Các tuần gần nhất phải lệch cùng một chiều, và mức lệch lớn hơn dao động ngẫu nhiên của lượng bán đó.</li>
      <li>Luôn so với dự báo gốc, nên khi số bán trở lại như dự báo thì điều chỉnh tự mất.</li>
      <li>Sau khi mô hình được cập nhật, điều chỉnh mức bán tạm dừng cho đến khi mô hình mới có đủ 2 tuần so sánh.</li>
    </ul>,
    related: ["yeu-to-cua-hang", "nguyen-tac-dieu-chinh"],
  },
  "thu-trong-tuan": {
    quick: <>
      <p>Cửa hàng có thể bán nhiều hơn vào một số ngày và ít hơn vào những ngày khác trong tuần.</p>
      <p>Hệ thống sử dụng lịch sử bán hàng để phân bổ lại dự báo giữa các thứ, nhưng không làm thay đổi tổng dự báo mỗi tuần do riêng yếu tố này.</p>
    </>,
    body: <>
      <h3>1. Vì sao cần điều chỉnh theo thứ trong tuần?</h3>
      <p>Mỗi cửa hàng có thói quen bán hàng khác nhau.</p>
      <p>Cửa hàng thời trang tại khu vực văn phòng có thể bán nhiều vào các ngày làm việc. Trong khi đó, cửa hàng gần trung tâm mua sắm có thể bán nhiều hơn vào cuối tuần.</p>
      <p>Mô hình AI đã tính đến thứ trong tuần khi đưa ra dự báo gốc. Tuy nhiên, dự báo gốc có thể chưa phản ánh sát thói quen mua hàng của từng cửa hàng.</p>
      <p>Điều chỉnh theo thứ trong tuần giúp hệ thống sửa phần sai lệch còn lại này.</p>

      <h3>2. Hệ thống học từ dữ liệu nào?</h3>
      <p>Hệ thống đối chiếu dự báo gốc với số bán thực tế trong các tuần trước của cửa hàng.</p>
      <p>Để không nhầm ảnh hưởng của khuyến mãi hoặc dịp lễ với thói quen mua hàng trong tuần, hệ thống ưu tiên các ngày bán hàng bình thường.</p>
      <Table head={["Dữ liệu được sử dụng", "Dữ liệu bị loại"]} label="Dữ liệu dùng để học thứ trong tuần" rows={[
        ["Ngày cửa hàng mở bán", "Ngày cửa hàng nghỉ"], ["Mặt hàng còn hàng", "Ngày hết hàng hoặc chưa rõ tồn kho"],
        ["Ngày không khuyến mãi", "Ngày khuyến mãi"], ["Ngày không thuộc giai đoạn dịp lễ", "Ngày thuộc giai đoạn dịp lễ"],
      ]} />
      <p>Yếu tố này được học từ dữ liệu của <strong>cả cửa hàng</strong>, không chỉ từ riêng một mặt hàng. Nhờ đó, hệ thống có thể nhận biết thói quen mua hàng chung ngay cả khi từng mặt hàng có ít lượt bán.</p>

      <h3>3. Hệ thống xác định mức điều chỉnh như thế nào?</h3>
      <ol className="fg-steps">
        <li><strong>Đối chiếu dự báo với số bán thực tế.</strong> Xem dự báo của mỗi ngày đang cao hơn hay thấp hơn số bán.</li>
        <li><strong>Loại bỏ sai lệch chung của mặt hàng.</strong> Tránh nhầm việc một mặt hàng vốn bán chạy hơn dự báo với việc cửa hàng bán mạnh vào một thứ nhất định.</li>
        <li><strong>Xác định đặc điểm bán hàng của từng thứ.</strong> Tổng hợp dữ liệu để tìm ra những thứ thường bán cao hơn hoặc thấp hơn dự báo.</li>
        <li><strong>Kiểm tra trên các tuần gần nhất.</strong> Chỉ sử dụng điều chỉnh khi đủ dữ liệu và kết quả kiểm tra cho thấy dự báo được cải thiện đủ mức yêu cầu.</li>
        <li><strong>Phân bổ lại dự báo.</strong> Tăng dự báo ở những thứ bán cao hơn và giảm ở những thứ bán thấp hơn, đồng thời giữ nguyên tổng dự báo của tuần ở bước điều chỉnh này.</li>
      </ol>

      <h3>4. Ví dụ về điều chỉnh theo thứ trong tuần</h3>
      <Callout kind="example" title="Ví dụ">
        <p>Giả sử mô hình dự báo một mặt hàng bán được 2 cái mỗi ngày, tương ứng 14 cái trong một tuần.</p>
        <p>Sau khi học từ dữ liệu bán hàng của cửa hàng, hệ thống xác định cần giảm dự báo vào thứ Hai và thứ Sáu, đồng thời tăng vào thứ Ba, thứ Tư và thứ Năm.</p>
        <Table head={["Thứ", "Dự báo gốc", "Mức điều chỉnh", "Sau điều chỉnh"]} label="Ví dụ phân bổ lại dự báo theo thứ" numeric={[1, 2, 3]} rows={[
          ["Thứ Hai", "2 cái", "−20%", "1,6 cái"], ["Thứ Ba", "2 cái", "+10%", "2,2 cái"], ["Thứ Tư", "2 cái", "+10%", "2,2 cái"],
          ["Thứ Năm", "2 cái", "+10%", "2,2 cái"], ["Thứ Sáu", "2 cái", "−10%", "1,8 cái"], ["Thứ Bảy", "2 cái", "Không đổi", "2 cái"],
          ["Chủ Nhật", "2 cái", "Không đổi", "2 cái"],
        ]} total={["Tổng", "14 cái", "", "14 cái"]} />
        <p className="fg-result"><strong>Tổng dự báo gốc: 14 cái → Tổng sau điều chỉnh: 14 cái</strong><span>Tổng số lượng dự kiến bán không đổi. Chỉ thời điểm dự kiến bán được hàng thay đổi.</span></p>
      </Callout>
      <p>Ví dụ trên chỉ xét riêng yếu tố Thứ trong tuần. Nếu có thêm khuyến mãi, dịp lễ hoặc các yếu tố khác, tổng dự báo cuối cùng có thể thay đổi.</p>

      <h3>5. Khi nào hệ thống sử dụng điều chỉnh?</h3>
      <p>Hệ thống không tự động sử dụng mọi mức điều chỉnh học được từ dữ liệu.</p>
      <p>Trước khi sử dụng, điều chỉnh phải có đủ dữ liệu và được kiểm tra trên các tuần mới nhất được giữ riêng.</p>
      <Table head={["Trường hợp", "Hệ thống làm gì"]} label="Các trường hợp của điều chỉnh thứ trong tuần" rows={[
        ["Đủ dữ liệu, kiểm tra riêng và kiểm tra chung đều đạt yêu cầu", "Sử dụng điều chỉnh."],
        ["Đủ dữ liệu nhưng mức cần điều chỉnh dưới 5%", "Giữ nguyên dự báo."],
        ["Đủ dữ liệu để học, nhưng kiểm tra riêng hoặc kiểm tra chung không đạt yêu cầu", "Chưa sử dụng điều chỉnh."],
        ["Đủ dữ liệu để học nhưng chưa đủ dữ liệu gần nhất để kiểm tra", "Chờ kiểm chứng."],
        ["Chưa đủ dữ liệu để xác định đặc điểm bán hàng theo thứ", "Chờ thêm dữ liệu."],
      ]} />
      <p><strong>Ví dụ về kết quả kiểm tra</strong></p>
      <Table head={["Trước điều chỉnh", "Sau điều chỉnh", "Mức cải thiện"]} label="Ví dụ kết quả kiểm tra" numeric={[0, 1, 2]} rows={[["15%", "11%", "Giảm sai số khoảng 27%"]]} />
      <p>Kết quả đạt yêu cầu sai số giảm hơn 5% ở lần kiểm tra này.</p>
      <p>Điều chỉnh còn cần đạt yêu cầu khi kiểm tra chung với các yếu tố khác trước khi được sử dụng.</p>
      <p>Việc một điều chỉnh đạt yêu cầu kiểm tra không có nghĩa là mọi dự báo trong tương lai đều sẽ sát hơn. Hệ thống tiếp tục đánh giá lại khi có thêm dữ liệu.</p>

      <h3>6. Liên hệ với các yếu tố khác</h3>
      <p>Thứ trong tuần được tính trước Chu kỳ tháng, Khuyến mãi và Dịp lễ trong nhóm Yếu tố của cửa hàng.</p>
      <p>Ví dụ, cửa hàng thường bán mạnh vào thứ Bảy và đồng thời có chương trình khuyến mãi vào ngày đó.</p>
      <p>Khi đo ảnh hưởng của khuyến mãi, hệ thống cần tính đến mức bán của thứ Bảy trước, để phần tăng do cuối tuần không bị tính thêm một lần vào khuyến mãi.</p>
      <ol aria-label="Thứ tự các yếu tố của cửa hàng" className="fg-chain">
        {["Thứ trong tuần", "Chu kỳ tháng", "Khuyến mãi", "Dịp lễ", "Khuyến mãi trùng dịp lễ"].map((name) => <li className={name === "Thứ trong tuần" ? "current" : undefined} key={name}>{name}</li>)}
      </ol>
      <p>Cách tính theo thứ tự này giúp hạn chế việc nhiều yếu tố cùng điều chỉnh cho một nguyên nhân.</p>

      <h3>Xem kết quả ở đâu trong ứng dụng?</h3>
      <p>Bạn có thể xem điều chỉnh theo thứ trong tuần trong chi tiết cảnh báo hoặc dự báo của từng mặt hàng:</p>
      <p><strong>Điều chỉnh theo cửa hàng → Điều chỉnh đang áp dụng</strong></p>
      <p>Tại đây có:</p>
      <ul>
        <li>Thông tin yếu tố có đang được áp dụng trong 28 ngày tới hay không.</li>
        <li>Bảng Điều chỉnh theo thứ trong tuần.</li>
        <li>Lịch điều chỉnh theo yếu tố của cửa hàng.</li>
        <li>Mức điều chỉnh và căn cứ của từng ngày.</li>
      </ul>
      <p>Để xem điều kiện dữ liệu và kết quả kiểm tra, mở phần <strong>Các điều chỉnh hệ thống theo dõi</strong>.</p>
      <Callout kind="note" title="Lưu ý">
        <p>Mức điều chỉnh của một ngày trên lịch có thể khác mức trong bảng Điều chỉnh theo thứ trong tuần vì lịch còn tính đến chu kỳ tháng, khuyến mãi và dịp lễ.</p>
      </Callout>
    </>,
    formula: <>
      <h4>Điều kiện dữ liệu</h4>
      <Params label="Tham số hệ số thứ trong tuần" rows={[
        ["Phạm vi học", "Cả cửa hàng"],
        ["Số tuần tối thiểu", "8 tuần"],
        ["Số lượt mặt hàng-tuần tối thiểu", "40 lượt"],
        ["Dữ liệu dùng để học", "Ngày bán hàng bình thường, còn hàng"],
        ["Điều kiện tuần hợp lệ để học theo thứ", "Ít nhất 5 ngày thường"],
        ["Giới hạn hệ số", "×0,7–×1,3"],
        ["Dữ liệu kiểm tra giữ riêng", "2 tuần gần nhất"],
        ["Ngưỡng bỏ qua điều chỉnh nhỏ", "Dưới 5%"],
        ["Mức giảm sai số yêu cầu", "Hơn 5% (tương đối)"],
      ]} />
      <p>Một lượt mặt hàng-tuần là một mặt hàng có dữ liệu hợp lệ trong một tuần. Ví dụ 5 mặt hàng trong 8 tuần tạo ra tối đa 40 lượt mặt hàng-tuần.</p>
      <h4>Xác định độ lệch theo thứ</h4>
      <p>Trước khi xác định mức điều chỉnh của từng thứ, hệ thống loại bỏ phần lệch mức bán chung của mặt hàng.</p>
      <p>Ví dụ dự báo gốc trong một ngày là 10 cái, mức bán chung của mặt hàng trong tuần cao hơn dự báo khoảng 10%, nhưng ngày đó thực tế bán được 13 cái.</p>
      <p>Sau khi loại phần tăng chung, mức chênh lệch còn lại được minh họa bằng:</p>
      <Formula>{"13 ÷ (10 × 1,1) ≈ 1,18"}</Formula>
      <p>Phần còn lại khoảng 18% mới là căn cứ để xem xét ảnh hưởng riêng của ngày đó.</p>
      <p>Đây là mức đo từ dữ liệu, chưa phải hệ số cuối cùng được sử dụng.</p>
      <h4>Điều chỉnh thận trọng khi còn ít dữ liệu</h4>
      <p>Khi bằng chứng còn ít, mức điều chỉnh được kéo về gần 1 để hệ thống không phản ứng quá mạnh.</p>
      <Formula>{"H = 1 + (R − 1) × w\nw = n ÷ (n + 4)   (n = số tuần có thứ đó)"}</Formula>
      <ul>
        <li>R: mức lệch đo được từ dữ liệu.</li>
        <li>w: mức trọng số phụ thuộc vào lượng bằng chứng.</li>
        <li>H: mức điều chỉnh sau khi giảm bớt ảnh hưởng của dữ liệu ít.</li>
      </ul>
      <p>Khi có nhiều bằng chứng hơn, trọng số có thể lớn hơn và hệ thống điều chỉnh gần với mức đo được hơn.</p>
      <h4>Giữ nguyên tổng dự báo mỗi tuần</h4>
      <p>Sau khi phân bổ lại dự báo, cần đảm bảo tổng số lượng dự báo trước và sau khi chỉ áp dụng Thứ trong tuần không thay đổi.</p>
      <Formula>{"Σ F sau(d) = Σ F trước(d)   (cộng trên 7 ngày của mỗi tuần)"}</Formula>
      <p>Việc chuẩn hóa cần xét đến số lượng dự báo của từng ngày. Chỉ làm cho trung bình của bảy hệ số bằng 1 chưa đủ để đảm bảo tổng dự báo được giữ nguyên nếu lượng dự báo ban đầu giữa các ngày khác nhau.</p>
      <h4>Kiểm tra hiệu quả</h4>
      <Formula>{"mức cải thiện = (E trước − E sau) ÷ E trước × 100%\nví dụ: (15 − 11) ÷ 15 × 100% ≈ 26,7%"}</Formula>
      <p>Điều chỉnh đạt yêu cầu ở bước kiểm tra này vì mức cải thiện tương đối lớn hơn 5%. Hệ thống còn cần kiểm tra khi tính chung với các yếu tố đang sử dụng.</p>
    </>,
    related: ["muc-ban", "chu-ky-thang", "kiem-tra-dieu-chinh", "trang-thai-dieu-chinh"],
  },
  "chu-ky-thang": {
    quick: <p>Sửa khi cửa hàng bán mạnh đầu tháng (ngày 1–10), giữa tháng (11–20) hay cuối tháng (21 đến hết tháng) khác với mô hình nghĩ, ví dụ quanh kỳ nhận lương.</p>,
    formula: <>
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
    </>,
    body: <p>Mỗi tháng là một bằng chứng độc lập, và hệ số lấy trung vị của các tháng để một tháng bất thường không quyết định. Chỉ so các thứ có mặt ở cả ba giai đoạn, nên một giai đoạn có nhiều ngày cuối tuần hơn không bị hiểu nhầm là giai đoạn bán chạy hơn.</p>,
  },
  "khuyen-mai": {
    quick: <p>Sửa khi những ngày khuyến mãi của cửa hàng thường bán lệch so với dự báo, kể cả khi mô hình đã tính đến khuyến mãi.</p>,
    formula: <>
      <Formula>{"H = 1 + (R − 1) × n ÷ (n + 3)   (n = số đợt khuyến mãi)\ntheo nhóm hàng: H = H_cửa hàng + (R − H_cửa hàng) × n ÷ (n + 3)"}</Formula>
      <Params label="Tham số hệ số khuyến mãi" rows={[
        ["Ngày được tính", "Ngày giảm giá theo kế hoạch từ 5% trở lên và chạy đúng kế hoạch (lệch không quá 5 điểm %)"],
        ["Cần tối thiểu", "3 đợt và 30 ngày-sản phẩm"],
        ["Mức neo k", "3 đợt"],
        ["Giới hạn", "×0,5 đến ×2"],
        ["Kiểm tra", "Học trên các đợt cũ, thử trên các đợt mới nhất đủ 40 ngày-sản phẩm; luôn để lại ít nhất 1 đợt để học"],
      ]} />
    </>,
    body: <p>Hệ thống chỉ học từ những ngày khuyến mãi đã được lên kế hoạch trước, vì dự báo lúc đó mới biết có khuyến mãi. Mỗi nhóm hàng phản ứng giống nhau có hệ số riêng, và hệ số của nhóm được kéo về hệ số của cả cửa hàng cho tới khi chính nhóm đó đủ bằng chứng.</p>,
  },
  "dip-le": {
    quick: <p>Sửa khi những ngày quanh dịp lễ (trước và trong dịp, hoặc sau dịp) thường bán lệch dự báo. Mỗi nhóm dịp và mỗi giai đoạn có hệ số riêng.</p>,
    formula: <>
      <Formula>{"H = 1 + (R − 1) × n ÷ (n + 3)   (n = số lần có dịp)"}</Formula>
      <Params label="Tham số hệ số dịp lễ" rows={[
        ["Cần tối thiểu", "2 lần có dịp và 20 ngày-sản phẩm"],
        ["Mức neo k", "3 lần"],
        ["Giới hạn", "×0,5 đến ×2"],
      ]} />
      <Table head={["Dịp", "Nhóm", "Trước", "Trong", "Sau"]} label="Số ngày trước, trong và sau từng dịp lễ" rows={EVENT_WINDOWS} />
      <p>Giai đoạn "trước và trong dịp" gồm các ngày trước cộng các ngày trong dịp; giai đoạn "sau dịp" là các ngày sau.</p>
    </>,
    body: <p>Các dịp được gom thành bốn nhóm: Tết, dịp tặng quà, ngày hội mua sắm và mùa tựu trường. Một hệ số dịp tặng quà học từ cả 8/3, 20/10, Giáng sinh…, nên có đủ bằng chứng nhanh hơn từng dịp riêng lẻ.</p>,
  },
  "khuyen-mai-dip-le": {
    quick: <p>Khi khuyến mãi rơi vào dịp lễ, nhân riêng hệ số khuyến mãi với hệ số dịp có thể chưa đúng. Hệ số này sửa phần còn lệch.</p>,
    formula: <>
      <Formula>{"R = Σ bán thật ÷ Σ dự báo × (thứ × tháng × khuyến mãi × dịp, giữ trong ×0,5–×2)\nH = 1 + (R − 1) × n ÷ (n + 3)"}</Formula>
      <Params label="Tham số hệ số khuyến mãi trùng dịp" rows={[
        ["Ngày được tính", "Ngày khuyến mãi đúng kế hoạch nằm trong một giai đoạn của dịp"],
        ["Cần tối thiểu", "2 lần và 20 ngày-sản phẩm"],
        ["Mức neo k", "3 lần, kéo về ×1 (tức chỉ nhân hai hệ số riêng)"],
        ["Giới hạn", "×0,5 đến ×2"],
      ]} />
    </>,
    body: <p>Hai tác động có thể cộng dồn, bão hoà hoặc kích nhau. Khi còn ít bằng chứng, hệ số này gần ×1 và dự báo chỉ nhân hai hệ số riêng.</p>,
  },

  // ------------------------------------------------------------------ Kiểm chứng
  "cach-do-sai-so": {
    quick: <p>Ba con số: <strong>tỷ lệ sai số</strong> (lệch bao nhiêu phần trăm), <strong>sai số trung bình</strong> (lệch bao nhiêu sản phẩm mỗi tuần) và <strong>xu hướng sai lệch</strong> (hay dự báo thừa hay thiếu).</p>,
    formula: <Formula>{"WAPE = Σ |dự báo tuần − bán tuần| ÷ Σ bán tuần\nMAE  = Σ |dự báo tuần − bán tuần| ÷ số tuần\nBias = Σ (dự báo tuần − bán tuần) ÷ Σ bán tuần   (|Bias| < 5%: không nghiêng)"}</Formula>,
    body: <ul>
      <li>Tỷ lệ sai số so sánh được giữa các mã hàng và các cách dự báo. Mã hàng bán rất ít có thể có tỷ lệ trên 100%.</li>
      <li>Sai số trung bình cho biết mỗi tuần nhập theo dự báo có thể thừa hoặc thiếu khoảng bao nhiêu sản phẩm.</li>
      <li>Xu hướng dương là dự báo thừa (dễ tồn kho), âm là dự báo thiếu (dễ hết hàng).</li>
    </ul>,
  },
  "quy-trinh-kiem-chung": {
    quick: <p>Mỗi mã hàng được dự báo lại cho các tuần đã qua, chỉ với dữ liệu có trước tuần đó, rồi so với số bán thật.</p>,
    body: <ul>
      <li>Mỗi mã hàng được <strong>dự báo lại cho tối đa 6 tuần đã qua</strong>, mỗi lần một kỳ 7 ngày.</li>
      <li>Ngày hết hàng hoặc chưa rõ tồn kho bị loại khỏi cả dự báo lẫn số bán. Tuần còn dưới 4 ngày dùng được thì bỏ qua.</li>
      <li>Dự báo đang dùng được so với các cách đơn giản (trung bình 28 ngày, trung bình theo thứ, SES, Croston) trên cùng những ngày đó.</li>
      <li>Dự báo đang dùng được chấm với các điều chỉnh của đúng thời điểm mỗi tuần, chỉ học từ những tuần trước đó, nên không tuần nào được chấm bằng điều đã học từ chính nó.</li>
      <li>Kết quả chỉ nói về dự báo 7 ngày của từng mặt hàng, không dùng để đánh giá dự báo 14 hoặc 28 ngày hay cả cửa hàng.</li>
      <li>Trong khối <em>Chất lượng dự báo</em>, mục <strong>Xem kết quả kiểm tra từng tuần</strong> cho thấy dự báo kiểm tra lại và số bán của từng tuần; mục <strong>Xem chỉ số và phạm vi kiểm tra</strong> nằm trong đó cho thấy MAE, WAPE và Bias.</li>
    </ul>,
  },
  "chat-luong-du-bao": {
    quick: <p>Nhãn dựa trên kết quả kiểm tra dự báo trên các tuần đã qua: số tuần đã kiểm tra, sai số và xu hướng sai lệch.</p>,
    body: <>
      <ul>
        <li><strong>"Chưa có cảnh báo sai lệch"</strong>: Đã có đủ dữ liệu kiểm chứng theo điều kiện của hệ thống và chưa phát hiện trường hợp nào đạt ngưỡng cảnh báo sai lệch. Nhãn này không có nghĩa dự báo luôn chính xác. Vẫn nên xem mức lệch mỗi tuần và xu hướng sai lệch.</li>
        <li><strong>"Cần theo dõi thêm"</strong>: mới kiểm tra dưới 6 tuần, hoặc còn điểm hạn chế khác (ví dụ số bán gần đây tăng giảm thất thường).</li>
        <li><strong>"Cần lưu ý sai lệch"</strong>: dự báo lệch từ 50% trở lên và cao gấp 1,5 lần trở lên mức dao động tự nhiên của số bán; hoặc dự báo lệch về cùng một phía từ 20% trở lên ở ít nhất 3/4 số tuần đã kiểm tra.</li>
        <li><strong>"Chưa đủ dữ liệu kiểm chứng"</strong>: có dưới 2 tuần để kiểm tra, hoặc các tuần kiểm tra cộng lại bán chưa tới 10 đơn vị.</li>
      </ul>
      <p>Mặt hàng bán ít thì số bán tự dao động nhiều giữa các tuần: bán khoảng 5 cái mỗi tuần thì riêng phần dao động đã gây sai số khoảng 36%, nên sai số cao chưa hẳn là dự báo kém.</p>
      <p>Khi mặt hàng dùng mức bán trung bình gần đây, hệ thống chỉ hiển thị số liệu kiểm tra và ghi rõ phương pháp đang dùng, không gán nhãn chất lượng riêng (trừ khi chưa đủ dữ liệu kiểm chứng). Dự báo đã cũ được cảnh báo riêng.</p>
    </>,
  },

  // ------------------------------------------------------------------ Ứng dụng
  "canh-bao-het-hang": {
    quick: <p>Hệ thống mô phỏng lượng hàng có thể bán từng ngày: cộng hàng sắp về, loại phần hàng còn lại khi lô đến mốc xử lý, rồi trừ dự báo bán, để biết ngày nào có thể hết hàng.</p>,
    body: <>
      <h3>Hàng có thể bán</h3>
      <p>Hàng có thể bán không gồm hàng hỏng, lô không dùng được, lô đang cách ly, lô đã hết hạn và lô đã đến mốc xử lý cận hạn. Mốc xử lý là số ngày trước hạn dùng theo cài đặt của mặt hàng hoặc cửa hàng, hoặc sớm hơn khi kỳ trả hàng cho nhà cung cấp mở sớm hơn. Từ mốc này, quầy bán hàng không bán lô đó nữa.</p>
      <p>Việc không tính các lô này chỉ áp dụng cho phép dự báo, không làm giảm tồn kho hay đổi trạng thái lô. Vì vậy cảnh báo hàng cận hạn và cảnh báo hết hàng có thể cùng xuất hiện: cửa hàng vừa cần xử lý lô cận hạn, vừa cần nhập hàng thay thế.</p>

      <h3>Mô phỏng từng ngày</h3>
      <p>Mô phỏng bắt đầu từ lượng hàng có thể bán hôm nay, tức là không gồm các lô đã đến mốc xử lý. Sau đó, mỗi ngày đi qua bốn bước:</p>
      <ol className="fg-steps">
        <li>Nhận hàng: cộng hàng của các đơn dự kiến về trong ngày. Đơn đã quá ngày hẹn được tính là về sớm nhất vào ngày mai.</li>
        <li>Loại hàng không còn bán được: phần còn lại của lô đến mốc xử lý trong ngày. Mỗi lô chỉ bị loại một lần.</li>
        <li>Đáp ứng nhu cầu bán: ưu tiên bán lô có hạn dùng gần trước, sau đó đến hàng không theo lô và hàng mới nhập.</li>
        <li>Tồn kho không xuống dưới 0. Phần nhu cầu không đáp ứng được trong ngày là lượng bán có thể bỏ lỡ, không chuyển sang ngày hôm sau.</li>
      </ol>
      <p>Hàng không theo lô và hàng đang về chưa biết hạn dùng được tính đủ trong 28 ngày dự báo. Điều này không có nghĩa là hàng không có hạn dùng, mà hệ thống chưa tính được ảnh hưởng của hạn dùng trong trường hợp đó.</p>
      <p>Cảnh báo sắp hết hàng và đề xuất nhập dùng chính dự báo từng ngày ở trên, đã gồm các điều chỉnh theo cửa hàng. Số lượng đề xuất, ngày nên đặt và các mốc nhận hàng của từng mã hàng nằm trong tab <em>Cảnh báo &amp; xử lý</em>.</p>
      <p>Vì dự báo luôn có sai số, nên xem thêm khoảng có thể bán và nhãn độ tin cậy trước khi quyết định nhập nhiều.</p>
    </>,
  },
  "thuat-ngu": {
    quick: <p>Giải nghĩa các từ xuất hiện trong phần dự báo và điều chỉnh.</p>,
    body: <dl className="fg-terms">{TERMS.map(([term, meaning]) => <div key={term}><dt>{term}</dt><dd>{meaning}</dd></div>)}</dl>,
  },
};

export const GUIDE_ARTICLES: Record<string, GuideArticle> = { ...BASE_ARTICLES, ...MORE_ARTICLES };
