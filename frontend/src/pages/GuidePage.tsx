import { ArrowRightOutlined, BulbOutlined, CheckCircleFilled, EditOutlined, WarningOutlined } from '@ant-design/icons';
import { Button, Image, Spin } from 'antd';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import RichText from '../components/RichText';
import { useAuth } from '../hooks/auth';
import { markGuideSeen, useGuide } from '../utils/guide';

// Trình sửa chỉ admin dùng → tải riêng, nhân sự không phải tải
const GuideEditor = lazy(() => import('../components/GuideEditor'));

export default function GuidePage() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const { guide, custom, isLoading } = useGuide();
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (user && !isLoading) markGuideSeen(user.id, guide.rev);
  }, [user, isLoading, guide.rev]);

  if (isLoading) return <Spin style={{ display: 'block', margin: 60 }} />;

  if (editing)
    return (
      <Suspense fallback={<Spin style={{ display: 'block', margin: 60 }} />}>
        <GuideEditor initial={guide} custom={custom} onDone={() => setEditing(false)} />
      </Suspense>
    );

  const jump = (id: string) => document.getElementById(`gd-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const next = isAdmin ? '/dashboard' : '/my-shifts';

  return (
    <div className="gd">
      <header className="gd-hero">
        <div className="gd-hero-kicker">Hướng dẫn sử dụng</div>
        <h1>Chào {user?.fullName.split(' ').pop()}, cùng làm quen với web Mùa Đông Ấm nhé!</h1>
        <p>
          Đọc khoảng 3 phút. Mở lại lúc nào cũng được ở mục <b>Hướng dẫn</b> trên menu.
        </p>
        <div className="gd-hero-actions">
          <Button type="primary" size="large" onClick={() => navigate(next)} icon={<ArrowRightOutlined />} iconPosition="end">
            {isAdmin ? 'Về trang tổng quan' : 'Đã hiểu, vào Lịch trực'}
          </Button>
          {isAdmin && (
            <Button size="large" icon={<EditOutlined />} onClick={() => setEditing(true)} className="gd-edit-btn">
              Sửa hướng dẫn
            </Button>
          )}
        </div>
      </header>

      <nav className="gd-toc" aria-label="Mục lục">
        {guide.sections.map((s, i) => (
          <button key={s.id + i} type="button" onClick={() => jump(s.id)}>
            <span className="gd-toc-no">{i + 1}</span>
            {s.emoji} {s.title}
          </button>
        ))}
      </nav>

      {guide.sections.map((s, si) => (
        <section key={s.id + si} id={`gd-${s.id}`} className="gd-sec">
          <h2>
            <span className="gd-sec-no">{si + 1}</span>
            {s.emoji} {s.title}
          </h2>
          {s.lead && (
            <p className="gd-lead">
              <RichText text={s.lead} />
            </p>
          )}
          <ol className="gd-steps">
            {s.steps.map((st, i) => (
              <li key={i} className={st.img ? 'gd-step has-img' : 'gd-step'}>
                <div className="gd-step-text">
                  <h3>
                    <span className="gd-step-no">{i + 1}</span>
                    {st.title}
                  </h3>
                  <p>
                    <RichText text={st.body} />
                  </p>
                </div>
                {st.img && (
                  <div className="gd-phone">
                    <Image src={st.img} alt={st.title} loading="lazy" preview={{ mask: 'Phóng to' }} />
                  </div>
                )}
              </li>
            ))}
          </ol>
          {s.tip && (
            <div className="gd-note tip">
              <BulbOutlined />{' '}
              <span>
                <RichText text={s.tip} />
              </span>
            </div>
          )}
          {s.warn && (
            <div className="gd-note warn">
              <WarningOutlined />{' '}
              <span>
                <RichText text={s.warn} />
              </span>
            </div>
          )}
        </section>
      ))}

      {guide.faq.length > 0 && (
        <section className="gd-sec">
          <h2>
            <span className="gd-sec-no">?</span> Hay gặp
          </h2>
          <ul className="gd-faq">
            {guide.faq.map((f, i) => (
              <li key={i}>
                <b>{f.q}</b>
                <span>
                  <RichText text={f.a} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="gd-end">
        <CheckCircleFilled /> Xong rồi!
        <Button type="primary" size="large" block onClick={() => navigate(next)} style={{ marginTop: 12 }}>
          {isAdmin ? 'Về trang tổng quan' : 'Vào Lịch trực'}
        </Button>
      </footer>
    </div>
  );
}
