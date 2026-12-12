/**
 * Nội dung trang Hướng dẫn. Admin sửa trên web → lưu ở server (Cài đặt "guide.content");
 * chưa sửa lần nào thì dùng bản mặc định bên dưới.
 * Định dạng chữ rút gọn: **đậm**, `mã`, xuống dòng.
 */
export interface GuideStep {
  title: string;
  body: string;
  /** /guide/xxx.webp (ảnh có sẵn) hoặc /api/files/public/guide/... (admin tải lên) */
  img: string | null;
}

export interface GuideSection {
  id: string;
  emoji: string;
  title: string;
  lead: string;
  tip: string;
  warn: string;
  steps: GuideStep[];
}

export interface GuideFaq {
  q: string;
  a: string;
}

export interface GuideContent {
  rev: number;
  updatedAt?: string;
  sections: GuideSection[];
  faq: GuideFaq[];
}

const img = (name: string) => `/guide/${name}.webp`;

/** Tăng số này khi sửa bản mặc định mà muốn mọi nhân sự tự thấy lại hướng dẫn */
export const DEFAULT_GUIDE_REV = 2;

export const DEFAULT_GUIDE: GuideContent = {
  rev: DEFAULT_GUIDE_REV,
  sections: [
    {
      id: 'bat-dau',
      emoji: '👋',
      title: 'Bắt đầu',
      lead: 'Web dùng tốt nhất trên điện thoại. Mở bằng Chrome / Safari, có thể "Thêm vào màn hình chính" để mở nhanh như app.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'Đăng nhập',
          body: '**Tên đăng nhập** là họ tên viết liền, không dấu – VD `Phan Gia Vinh` → `phangiavinh`. Mật khẩu được gửi trong nhóm.\nĐăng nhập xong, bấm vào **ảnh đại diện góc phải → Đổi mật khẩu** để đặt mật khẩu riêng.',
          img: img('dang-nhap'),
        },
        {
          title: 'Thanh menu dưới cùng',
          body: '**Bán hàng** · **Quyên góp** · **Kiểm hàng** · **Đơn hàng** · **Lịch trực**. Mục **Thêm** có Trang cá nhân và trang Hướng dẫn này.\nChuông 🔔 trên cùng báo khi có lịch mới, ai nhờ bạn đổi ca…',
          img: img('menu-duoi'),
        },
      ],
    },
    {
      id: 'bao-lich',
      emoji: '🗓️',
      title: 'Báo lịch rảnh',
      lead: 'Mỗi tuần admin mở 1 đợt báo lịch. Bạn tick các ca mình rảnh, admin dựa vào đó để xếp ca.',
      tip: '',
      warn: 'Phải bấm **Gửi / Cập nhật** thì admin mới thấy. Qua hạn chót là không sửa được nữa – cần sửa thì nhắn admin.',
      steps: [
        {
          title: 'Vào Lịch trực → Báo lịch rảnh',
          body: 'Xem tuần đang mở và **hạn chót**. Trước hạn chót bạn sửa lại bao nhiêu lần cũng được.',
          img: img('bao-lich-1'),
        },
        {
          title: 'Tick các ca rảnh',
          body: 'Ô **đỏ** là đã tick, muốn **huỷ** thì tick lần nữa .\nBấm chọn **Rảnh cả ngày** để trực full ca trong ngày đấy .\nCa **Hỗ trợ** là Setup sáng (dựng bàn) và Thu dọn tối.\nChọn xong bấm **Gửi / Cập nhật** ở thanh dưới.',
          img: img('bao-lich-2'),
        },
      ],
    },
    {
      id: 'ca-truc',
      emoji: '🙋',
      title: 'Xem ca trực & đổi ca trực',
      lead: 'Khi admin công bố lịch, bạn nhận thông báo và thấy ca của mình ở Lịch trực → Ca của tôi.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'Ca của tôi',
          body: 'Thẻ **Ca sắp tới** là những ca gần nhất bạn sẽ trực.',
          img: img('ca-sap-toi'),
        },
        {
          title: 'Đổi ca nếu bận',
          body: '**Nhờ 1 người**: chọn người đã đồng ý với bạn. **Ai rảnh cũng được**: cả khu thấy và ai bấm Nhận trước thì lấy ca.\nKhông cần admin duyệt. Bạn **vẫn có tên trong ca** cho tới khi có người bấm Nhận.',
          img: img('doi-ca'),
        },
        {
          title: 'Nhận ca nếu rảnh',
          body: 'Thẻ **Đang cần người nhận ca** là ca trực sắp tới cần người nhận. Nếu rảnh bạn có thể bấm nhận ca để nhận ca trực.',
          img: img('nhan-ca'),
        },
        {
          title: 'Lịch trực mọi người',
          body: 'Xem cả bảng lịch tuần: ô vàng là trưởng ca.\nThẻ trên cùng cho biết giờ này ai đang trực ở G3 hoặc GD4.',
          img: img('lich-moi-nguoi'),
        },
      ],
    },
    {
      id: 'ban-hang',
      emoji: '🛒',
      title: 'Vào ca & bán hàng',
      lead: 'Tới giờ ca, web tự nhắc bạn vào ca. Ai cùng khu cũng bán được trong giờ ca, không cần có tên trong ca.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'Bấm "Vào ca (điểm danh)"',
          body: 'Tới giờ, mở web là hiện thông báo nếu bạn đến ca trực.\n**Lưu ý**: Ai cũng có thể bán được trong mọi thời điểm, ko nhất thiết phải người trực mới bán được.',
          img: img('vao-ca'),
        },
        { title: 'Chọn hàng', body: 'Trang Bán hàng hiện điểm bán và ca đang tính. Chỉnh số lượng bằng − / +, bấm **Thêm vào giỏ**.', img: img('ban-hang') },
        { title: 'Xem giỏ hàng', body: 'Bấm **Xem giỏ hàng** để kiểm tra lại đơn trước khi để cho khách thanh toán.', img: img('chon-hang') },
        {
          title: 'Chọn cách trả tiền',
          body: 'Tên người mua không bắt buộc.\nChọn **Chuyển khoản** → bấm **Thanh toán – hiện QR**.\nHoặc chọn  **Tiền mặt** → bấm **Thu tiền mặt** sau khi đã cầm tiền.',
          img: img('gio-hang-ck'),
        },
      ],
    },
    {
      id: 'chuyen-khoan',
      emoji: '💳',
      title: 'Khách chuyển khoản',
      lead: 'Mã QR đã có sẵn số tiền và nội dung. Tiền về tài khoản CLB là đơn tự xác nhận – không cần làm gì thêm.',
      tip: '',
      warn: 'Trong trường hợp nghẽn mạng, phải chụp lại bill để biết khách đã chuyển khoản thành công.\nTránh trường hợp có mấy khứa lừa tiền mua hàng :)) Nếu bắt được đánh chết mọe nó đi.',
      steps: [
        {
          title: 'Đưa khách quét mã QR',
          body: '⚠️ Lưu ý: Nhắc khách **giữ nguyên nội dung chuyển khoản** (mã đơn, VD `MDA…`) – web dựa vào mã này để khớp tiền.\nNếu ko đúng nội dung thì không khớp được tiền.',
          img: img('qr'),
        },
        {
          title: 'Chờ thanh toán',
          body: 'Tiền về là màn hình tự chuyển thành “Đã nhận”.\n\n⚠️ Lưu ý: Nếu khách **đã chuyển nhưng tiền chưa về** (ngân hàng chậm) mà khách đang vội: bấm **Chụp bill để giao hàng** và chụp màn hình chuyển khoản trên máy khách.',
          img: img('cho-tien'),
        },
        {
          title: 'Đã nhận tiền và giao hàng',
          body: 'Màn hình hiện thông báo ** Đã nhận tiền**.\n\n⚠️ Lưu ý:  Tiền chuyển khoản về sau khi đã chụp bill chuyển khoản (Do lỗi nghẽn mạng hoặc ngân hàng lỗi) thì không bị tính thành 2 lần vì nó tự khớp mã đơn. ĐÈO PHẢI LO!',
          img: img('da-nhan'),
        },
        {
          title: 'Khách đổi ý, không chuyển nữa',
          body: 'Bấm dấu **X** sẽ hiện **Bỏ hẳn đơn** trong trường hợp khách không muốn mua nữa.\nBấm **Tiếp tục đơn** để thực hiện tiếp quy trình bán hàng.',
          img: img('bo-don'),
        },
      ],
    },
    {
      id: 'tien-mat',
      emoji: '💵',
      title: 'Khách trả tiền mặt',
      lead: 'Trong giỏ hàng chọn **Tiền mặt**, nhận đủ tiền rồi bấm **Thu tiền mặt**.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'Thu tiền mặt',
          body: 'Đếm đủ tiền mặt trước thì mới bấm **Thu tiền mặt**.\nTiền mặt cả ca được web cộng sẵn để cuối ca đối chiếu két.',
          img: img('tien-mat'),
        },
      ],
    },
    {
      id: 'quyen-gop',
      emoji: '🎁',
      title: 'Nhận quyên góp',
      lead: 'Vào Quyên góp → Nhận quyên góp. Chọn điểm nhận, ghi tên người góp.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'Quyên góp chuyển khoản',
          body: 'Chạm mã QR để phóng to cho khách quét, góp bao nhiêu cũng được.\nKhách chuyển xong thì bấm **Chụp bill khách đã chuyển** (bắt buộc nhé cả nhà ơi) rồi bấm **Ghi nhận quyên góp**.',
          img: img('qg-chuyen-khoan'),
        },
        {
          title: 'Quyên góp tiền mặt',
          body: 'Chọn **Tiền mặt** và nhập đủ **số tiền đã nhận** của khách rồi bấm **Đã nhận tiền mặt**. OKE OKE CÁI NÀY CŨNG NHỚ ĐẾM TIỀN MẶT KĨ NHA CẢ NHÀ',
          img: img('qg-tien-mat'),
        },
      ],
    },
    {
      id: 'kiem-hang',
      emoji: '📦',
      title: 'Kiểm hàng',
      lead: 'Phần này là phần QUAN TRỌNG NHẤT NHÉ CẢ NHÀ ƠI.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'SET UP: dành cho những ai mang hàng tới đầu ngày',
          body: 'Mọi người chỉ đơn giản là ghi số lượng các món hàng đã nhập từ đầu ngày nhé.\n⚠️ À **lưu ý** thêm: Nếu cả nhà mang thêm vào buổi chiều thì hãy báo lên nhóm nha.',
          img: img('kh-dau-ngay'),
        },
        {
          title: 'Ca 1',
          body: 'Mọi người bày hàng lên bàn thì hãy nhập vào phần **Đầu ca**. Ví dụ đưa 8 hộp crinkle lên bàn thì nhập vào 8 hộp.\nTrong quá trình bán nếu hết hàng, sau khi bổ sung hàng lên bàn hãy nhập cột **Fill thêm**.',
          img: img('kh-ca-1'),
        },
        {
          title: 'ÉT Ô ÉT',
          body: 'Thẻ vàng trên cùng nhắc việc cần làm ngay, ét ô ét lắm đấy :>>\nVí dụ:  hàng trên bàn sắp hết thì lấy thêm trong thùng rồi bấm vào **Ghi fill thêm**. Bán ra bao nhiêu web tự trừ, cuối ca phần còn lại tự chuyển sang ca sau.',
          img: img('kiem-hang'),
        },
      ],
    },
  ],
  faq: [
    { q: 'Mạng lag, lỡ bấm thanh toán 2 lần?', a: 'Không sao – web chỉ tạo 1 đơn.' },
    { q: 'Khách chuyển khoản ghi sai nội dung?', a: 'Chụp bill để giao hàng như bình thường, admin sẽ khớp tay ở mục "Tiền về tài khoản".' },
    { q: 'Quên mật khẩu?', a: 'Nhắn admin đặt lại.' },
    { q: 'Không thấy nút Vào ca?', a: 'Chỉ hiện trong giờ ca của bạn. Kiểm tra lại ở Lịch trực → Ca của tôi.' },
  ],
};
