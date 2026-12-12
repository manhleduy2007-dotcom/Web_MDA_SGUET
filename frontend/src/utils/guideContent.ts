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

export const DEFAULT_GUIDE: GuideContent = {
  rev: 1,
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
          img: null,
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
          title: 'Chạm vào các ca bạn rảnh',
          body: 'Ô **đỏ** = đã chọn, chạm lần nữa để bỏ. **Rảnh cả ngày** chọn hết 1 ngày. Khung **Hỗ trợ** là Setup sáng (dựng bàn) và Thu dọn tối.\nChọn xong bấm **Gửi / Cập nhật** ở thanh dưới.',
          img: img('bao-lich-2'),
        },
      ],
    },
    {
      id: 'ca-truc',
      emoji: '🙋',
      title: 'Xem ca & đổi ca',
      lead: 'Khi admin công bố lịch, bạn nhận thông báo và thấy ca của mình ở Lịch trực → Ca của tôi.',
      tip: 'Đổi ca được tới trước giờ ca bắt đầu. Ca đã có người bấm "Vào ca" thì không đổi được nữa.',
      warn: '',
      steps: [
        {
          title: 'Ca của tôi',
          body: 'Thẻ trên cùng là ca gần nhất của bạn. Bên dưới là các ca sắp tới, và mục **Đang cần người nhận ca** – ai bận nhờ người thay, bạn rảnh thì bấm **Nhận ca**.',
          img: img('ca-cua-toi'),
        },
        {
          title: 'Không đi được? Bấm Đổi ca',
          body: '**Nhờ 1 người**: chọn người đã đồng ý với bạn. **Ai rảnh cũng được**: cả khu thấy và ai bấm Nhận trước thì lấy ca.\nKhông cần admin duyệt. Bạn **vẫn có tên trong ca** cho tới khi có người bấm Nhận.',
          img: img('doi-ca'),
        },
        {
          title: 'Lịch trực mọi người',
          body: 'Xem cả bảng lịch tuần: ô vàng = trưởng ca, tên đỏ = bạn. Thẻ trên cùng cho biết giờ này ai đang trực ở G3 / GD4.',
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
          body: 'Tới giờ, mở web là hiện bảng này. Vào ca xong là bán được. Ca **tự kết thúc theo giờ**, không cần bấm kết ca.',
          img: img('vao-ca'),
        },
        { title: 'Chọn hàng', body: 'Trang Bán hàng hiện điểm bán và ca đang tính. Chỉnh số lượng bằng − / +, bấm **Thêm vào giỏ**.', img: img('ban-hang') },
        { title: 'Xem giỏ hàng', body: 'Thanh dưới hiện tổng tiền. Bấm **Xem giỏ hàng** để kiểm lại.', img: img('chon-hang') },
        {
          title: 'Chọn cách trả tiền',
          body: 'Tên người mua không bắt buộc. Chọn **Chuyển khoản** → bấm **Thanh toán – hiện QR**, hoặc **Tiền mặt** → bấm **Thu tiền mặt** sau khi đã cầm tiền.',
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
      warn: 'Chỉ chụp bill khi đã **tận mắt thấy** màn hình chuyển tiền thành công trên máy khách. Admin đối soát mọi đơn giao theo bill mà tiền không về.',
      steps: [
        {
          title: 'Đưa khách quét mã QR',
          body: 'Nhắc khách **giữ nguyên nội dung chuyển khoản** (mã đơn, VD `MDA…`) – web dựa vào mã này để khớp tiền.',
          img: img('qr'),
        },
        {
          title: 'Chờ tiền về',
          body: 'Tiền về là màn hình tự chuyển "Đã nhận". Nếu khách **đã chuyển nhưng tiền chưa về** (ngân hàng chậm) mà khách đang vội: bấm **Chụp bill để giao hàng**, chụp màn hình chuyển khoản trên máy khách.',
          img: img('cho-tien'),
        },
        {
          title: 'Đã nhận tiền – giao hàng',
          body: 'Thấy dấu tích xanh là giao hàng cho khách. Tiền về sau (nếu đã chụp bill) sẽ tự khớp vào đúng đơn, không bị tính 2 lần.',
          img: img('da-nhan'),
        },
        {
          title: 'Khách đổi ý, không chuyển nữa',
          body: 'Bấm dấu **X** → **Bỏ hẳn đơn**: đơn bị xoá, hàng tự trả về bàn. Khách đã chuyển thì chọn **Tiếp tục đơn** và chờ thêm.',
          img: img('bo-don'),
        },
      ],
    },
    {
      id: 'tien-mat',
      emoji: '💵',
      title: 'Khách trả tiền mặt',
      lead: 'Trong giỏ hàng chọn Tiền mặt, nhận đủ tiền rồi bấm Thu tiền mặt.',
      tip: '',
      warn: '',
      steps: [{ title: 'Thu tiền mặt', body: 'Đếm tiền trước, bấm sau. Tiền mặt cả ca được web cộng sẵn để cuối ca đối chiếu két.', img: img('tien-mat') }],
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
          body: 'Chạm mã QR để phóng to cho khách quét, góp bao nhiêu cũng được. Khách chuyển xong, bấm **Chụp bill khách đã chuyển** (bắt buộc) rồi **Ghi nhận quyên góp**.',
          img: img('qg-chuyen-khoan'),
        },
        { title: 'Quyên góp tiền mặt', body: 'Chọn **Tiền mặt**, nhập **số tiền đã nhận** rồi bấm **Đã nhận tiền mặt**.', img: img('qg-tien-mat') },
      ],
    },
    {
      id: 'kiem-hang',
      emoji: '📦',
      title: 'Kiểm hàng',
      lead: 'Mỗi ca chỉ cần ghi hàng bày lên bàn và hàng lấy thêm (fill) – còn lại web tự tính.',
      tip: '',
      warn: '',
      steps: [
        {
          title: 'Làm theo "Việc tiếp theo của bạn"',
          body: 'Khung vàng trên cùng nhắc việc cần làm ngay, VD hàng trên bàn sắp hết → lấy thêm trong thùng rồi bấm **Ghi fill thêm**. Bán ra bao nhiêu web tự trừ, cuối ca phần còn lại tự chuyển sang ca sau.',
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
