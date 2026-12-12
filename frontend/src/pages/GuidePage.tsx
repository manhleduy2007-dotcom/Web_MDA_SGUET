import { ArrowRightOutlined, BulbOutlined, CheckCircleFilled, WarningOutlined } from '@ant-design/icons';
import { Button, Image } from 'antd';
import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/auth';
import { markGuideSeen } from '../utils/guide';

interface Step {
  title: string;
  body: ReactNode;
  img?: string;
  alt?: string;
}

interface Section {
  id: string;
  emoji: string;
  title: string;
  lead: ReactNode;
  steps: Step[];
  tip?: ReactNode;
  warn?: ReactNode;
}

const SECTIONS: Section[] = [
  {
    id: 'bat-dau',
    emoji: '👋',
    title: 'Bắt đầu',
    lead: 'Web dùng tốt nhất trên điện thoại. Mở bằng Chrome / Safari, có thể "Thêm vào màn hình chính" để mở nhanh như app.',
    steps: [
      {
        title: 'Đăng nhập',
        body: (
          <>
            <b>Tên đăng nhập</b> là họ tên viết liền, không dấu – VD <code>Phan Gia Vinh</code> → <code>phangiavinh</code>. Mật khẩu được gửi trong nhóm.
            Đăng nhập xong, bấm vào <b>ảnh đại diện góc phải → Đổi mật khẩu</b> để đặt mật khẩu riêng.
          </>
        ),
        img: 'dang-nhap',
        alt: 'Màn hình đăng nhập',
      },
      {
        title: 'Thanh menu dưới cùng',
        body: (
          <>
            <b>Bán hàng</b> · <b>Quyên góp</b> · <b>Kiểm hàng</b> · <b>Đơn hàng</b> · <b>Lịch trực</b>. Mục <b>Thêm</b> có Trang cá nhân và trang Hướng dẫn này.
            Chuông 🔔 trên cùng báo khi có lịch mới, ai nhờ bạn đổi ca…
          </>
        ),
      },
    ],
  },
  {
    id: 'bao-lich',
    emoji: '🗓️',
    title: 'Báo lịch rảnh',
    lead: 'Mỗi tuần admin mở 1 đợt báo lịch. Bạn tick các ca mình rảnh, admin dựa vào đó để xếp ca.',
    steps: [
      {
        title: 'Vào Lịch trực → Báo lịch rảnh',
        body: <>Xem tuần đang mở và <b>hạn chót</b>. Trước hạn chót bạn sửa lại bao nhiêu lần cũng được.</>,
        img: 'bao-lich-1',
        alt: 'Trang báo lịch rảnh',
      },
      {
        title: 'Chạm vào các ca bạn rảnh',
        body: (
          <>
            Ô <b>đỏ</b> = đã chọn, chạm lần nữa để bỏ. <b>Rảnh cả ngày</b> chọn hết 1 ngày. Khung <b>Hỗ trợ</b> là Setup sáng (dựng bàn) và Thu dọn tối.
            Chọn xong bấm <b>Gửi / Cập nhật</b> ở thanh dưới.
          </>
        ),
        img: 'bao-lich-2',
        alt: 'Chọn ca rảnh',
      },
    ],
    warn: <>Phải bấm <b>Gửi / Cập nhật</b> thì admin mới thấy. Qua hạn chót là không sửa được nữa – cần sửa thì nhắn admin.</>,
  },
  {
    id: 'ca-truc',
    emoji: '🙋',
    title: 'Xem ca & đổi ca',
    lead: 'Khi admin công bố lịch, bạn nhận thông báo và thấy ca của mình ở Lịch trực → Ca của tôi.',
    steps: [
      {
        title: 'Ca của tôi',
        body: (
          <>
            Thẻ trên cùng là ca gần nhất của bạn. Bên dưới là các ca sắp tới, và mục <b>Đang cần người nhận ca</b> – ai bận nhờ người thay,
            bạn rảnh thì bấm <b>Nhận ca</b>.
          </>
        ),
        img: 'ca-cua-toi',
        alt: 'Ca của tôi',
      },
      {
        title: 'Không đi được? Bấm Đổi ca',
        body: (
          <>
            <b>Nhờ 1 người</b>: chọn người đã đồng ý với bạn. <b>Ai rảnh cũng được</b>: cả khu thấy và ai bấm Nhận trước thì lấy ca.
            Không cần admin duyệt. Bạn <b>vẫn có tên trong ca</b> cho tới khi có người bấm Nhận.
          </>
        ),
        img: 'doi-ca',
        alt: 'Đổi ca',
      },
      {
        title: 'Lịch trực mọi người',
        body: <>Xem cả bảng lịch tuần: ô vàng = trưởng ca, tên đỏ = bạn. Thẻ trên cùng cho biết giờ này ai đang trực ở G3 / GD4.</>,
        img: 'lich-moi-nguoi',
        alt: 'Lịch trực mọi người',
      },
    ],
    tip: <>Đổi ca được tới trước giờ ca bắt đầu. Ca đã có người bấm "Vào ca" thì không đổi được nữa.</>,
  },
  {
    id: 'ban-hang',
    emoji: '🛒',
    title: 'Vào ca & bán hàng',
    lead: 'Tới giờ ca, web tự nhắc bạn vào ca. Ai cùng khu cũng bán được trong giờ ca, không cần có tên trong ca.',
    steps: [
      {
        title: 'Bấm "Vào ca (điểm danh)"',
        body: <>Tới giờ, mở web là hiện bảng này. Vào ca xong là bán được. Ca <b>tự kết thúc theo giờ</b>, không cần bấm kết ca.</>,
        img: 'vao-ca',
        alt: 'Vào ca',
      },
      {
        title: 'Chọn hàng',
        body: <>Trang Bán hàng hiện điểm bán và ca đang tính. Chỉnh số lượng bằng − / +, bấm <b>Thêm vào giỏ</b>.</>,
        img: 'ban-hang',
        alt: 'Trang bán hàng',
      },
      {
        title: 'Xem giỏ hàng',
        body: <>Thanh dưới hiện tổng tiền. Bấm <b>Xem giỏ hàng</b> để kiểm lại.</>,
        img: 'chon-hang',
        alt: 'Đã thêm hàng vào giỏ',
      },
      {
        title: 'Chọn cách trả tiền',
        body: (
          <>
            Tên người mua không bắt buộc. Chọn <b>Chuyển khoản</b> → bấm <b>Thanh toán – hiện QR</b>, hoặc <b>Tiền mặt</b> → bấm{' '}
            <b>Thu tiền mặt</b> sau khi đã cầm tiền.
          </>
        ),
        img: 'gio-hang-ck',
        alt: 'Giỏ hàng',
      },
    ],
  },
  {
    id: 'chuyen-khoan',
    emoji: '💳',
    title: 'Khách chuyển khoản',
    lead: 'Mã QR đã có sẵn số tiền và nội dung. Tiền về tài khoản CLB là đơn tự xác nhận – không cần làm gì thêm.',
    steps: [
      {
        title: 'Đưa khách quét mã QR',
        body: <>Nhắc khách <b>giữ nguyên nội dung chuyển khoản</b> (mã đơn, VD <code>MDA…</code>) – web dựa vào mã này để khớp tiền.</>,
        img: 'qr',
        alt: 'Mã QR thanh toán',
      },
      {
        title: 'Chờ tiền về',
        body: (
          <>
            Tiền về là màn hình tự chuyển "Đã nhận". Nếu khách <b>đã chuyển nhưng tiền chưa về</b> (ngân hàng chậm) mà khách đang vội: bấm{' '}
            <b>Chụp bill để giao hàng</b>, chụp màn hình chuyển khoản trên máy khách.
          </>
        ),
        img: 'cho-tien',
        alt: 'Chờ tiền về',
      },
      {
        title: 'Đã nhận tiền – giao hàng',
        body: <>Thấy dấu tích xanh là giao hàng cho khách. Tiền về sau (nếu đã chụp bill) sẽ tự khớp vào đúng đơn, không bị tính 2 lần.</>,
        img: 'da-nhan',
        alt: 'Đã nhận tiền',
      },
      {
        title: 'Khách đổi ý, không chuyển nữa',
        body: <>Bấm dấu <b>X</b> → <b>Bỏ hẳn đơn</b>: đơn bị xoá, hàng tự trả về bàn. Khách đã chuyển thì chọn <b>Tiếp tục đơn</b> và chờ thêm.</>,
        img: 'bo-don',
        alt: 'Bỏ đơn',
      },
    ],
    warn: <>Chỉ chụp bill khi đã <b>tận mắt thấy</b> màn hình chuyển tiền thành công trên máy khách. Admin đối soát mọi đơn giao theo bill mà tiền không về.</>,
  },
  {
    id: 'tien-mat',
    emoji: '💵',
    title: 'Khách trả tiền mặt',
    lead: 'Trong giỏ hàng chọn Tiền mặt, nhận đủ tiền rồi bấm Thu tiền mặt.',
    steps: [
      {
        title: 'Thu tiền mặt',
        body: <>Đếm tiền trước, bấm sau. Tiền mặt cả ca được web cộng sẵn để cuối ca đối chiếu két.</>,
        img: 'tien-mat',
        alt: 'Thu tiền mặt',
      },
    ],
  },
  {
    id: 'quyen-gop',
    emoji: '🎁',
    title: 'Nhận quyên góp',
    lead: 'Vào Quyên góp → Nhận quyên góp. Chọn điểm nhận, ghi tên người góp.',
    steps: [
      {
        title: 'Quyên góp chuyển khoản',
        body: (
          <>
            Chạm mã QR để phóng to cho khách quét, góp bao nhiêu cũng được. Khách chuyển xong, bấm <b>Chụp bill khách đã chuyển</b> (bắt buộc) rồi{' '}
            <b>Ghi nhận quyên góp</b>.
          </>
        ),
        img: 'qg-chuyen-khoan',
        alt: 'Quyên góp chuyển khoản',
      },
      {
        title: 'Quyên góp tiền mặt',
        body: <>Chọn <b>Tiền mặt</b>, nhập <b>số tiền đã nhận</b> rồi bấm <b>Đã nhận tiền mặt</b>.</>,
        img: 'qg-tien-mat',
        alt: 'Quyên góp tiền mặt',
      },
    ],
  },
  {
    id: 'kiem-hang',
    emoji: '📦',
    title: 'Kiểm hàng',
    lead: 'Mỗi ca chỉ cần ghi hàng bày lên bàn và hàng lấy thêm (fill) – còn lại web tự tính.',
    steps: [
      {
        title: 'Làm theo "Việc tiếp theo của bạn"',
        body: (
          <>
            Khung vàng trên cùng nhắc việc cần làm ngay, VD hàng trên bàn sắp hết → lấy thêm trong thùng rồi bấm <b>Ghi fill thêm</b>. Bán ra bao
            nhiêu web tự trừ, cuối ca phần còn lại tự chuyển sang ca sau.
          </>
        ),
        img: 'kiem-hang',
        alt: 'Kiểm hàng',
      },
    ],
  },
];

const FAQ: { q: string; a: ReactNode }[] = [
  { q: 'Mạng lag, lỡ bấm thanh toán 2 lần?', a: 'Không sao – web chỉ tạo 1 đơn.' },
  { q: 'Khách chuyển khoản ghi sai nội dung?', a: 'Chụp bill để giao hàng như bình thường, admin sẽ khớp tay ở mục "Tiền về tài khoản".' },
  { q: 'Quên mật khẩu?', a: 'Nhắn admin đặt lại.' },
  { q: 'Không thấy nút Vào ca?', a: 'Chỉ hiện trong giờ ca của bạn. Kiểm tra lại ở Lịch trực → Ca của tôi.' },
];

export default function GuidePage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) markGuideSeen(user.id);
  }, [user]);

  const jump = (id: string) => document.getElementById(`gd-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="gd">
      <header className="gd-hero">
        <div className="gd-hero-kicker">Hướng dẫn sử dụng</div>
        <h1>Chào {user?.fullName.split(' ').pop()}, cùng làm quen với web Mùa Đông Ấm nhé!</h1>
        <p>Đọc khoảng 3 phút. Mở lại lúc nào cũng được ở mục <b>Hướng dẫn</b> trên menu.</p>
        <Button type="primary" size="large" onClick={() => navigate('/my-shifts')} icon={<ArrowRightOutlined />} iconPosition="end">
          Đã hiểu, vào Lịch trực
        </Button>
      </header>

      <nav className="gd-toc" aria-label="Mục lục">
        {SECTIONS.map((s, i) => (
          <button key={s.id} type="button" onClick={() => jump(s.id)}>
            <span className="gd-toc-no">{i + 1}</span>
            {s.emoji} {s.title}
          </button>
        ))}
      </nav>

      {SECTIONS.map((s, si) => (
        <section key={s.id} id={`gd-${s.id}`} className="gd-sec">
          <h2>
            <span className="gd-sec-no">{si + 1}</span>
            {s.emoji} {s.title}
          </h2>
          <p className="gd-lead">{s.lead}</p>
          <ol className="gd-steps">
            {s.steps.map((st, i) => (
              <li key={st.title} className={st.img ? 'gd-step has-img' : 'gd-step'}>
                <div className="gd-step-text">
                  <h3>
                    <span className="gd-step-no">{i + 1}</span>
                    {st.title}
                  </h3>
                  <p>{st.body}</p>
                </div>
                {st.img && (
                  <div className="gd-phone">
                    <Image src={`/guide/${st.img}.webp`} alt={st.alt ?? st.title} loading="lazy" preview={{ mask: 'Phóng to' }} />
                  </div>
                )}
              </li>
            ))}
          </ol>
          {s.tip && (
            <div className="gd-note tip">
              <BulbOutlined /> <span>{s.tip}</span>
            </div>
          )}
          {s.warn && (
            <div className="gd-note warn">
              <WarningOutlined /> <span>{s.warn}</span>
            </div>
          )}
        </section>
      ))}

      <section className="gd-sec">
        <h2>
          <span className="gd-sec-no">?</span> Hay gặp
        </h2>
        <ul className="gd-faq">
          {FAQ.map((f) => (
            <li key={f.q}>
              <b>{f.q}</b>
              <span>{f.a}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="gd-end">
        <CheckCircleFilled /> Xong rồi! Ảnh minh hoạ dùng tên và số liệu giả.
        <Button type="primary" size="large" block onClick={() => navigate('/my-shifts')} style={{ marginTop: 12 }}>
          Vào Lịch trực
        </Button>
      </footer>
    </div>
  );
}
