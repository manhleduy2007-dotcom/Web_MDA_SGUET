import { ArrowRightOutlined, BulbOutlined, CheckCircleFilled, EditOutlined, LeftOutlined, RightOutlined, WarningOutlined } from '@ant-design/icons';
import { Button, Image, Spin } from 'antd';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import RichText from '../components/RichText';
import { useAuth } from '../hooks/auth';
import { markGuideSeen, useGuide } from '../utils/guide';
import type { GuideSection } from '../utils/guideContent';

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

      <div className="gd-body">
        <GuideToc sections={guide.sections} />
        <div className="gd-main">

      {guide.sections.map((s, si) => (
        <section key={s.id + si} id={`gd-${s.id}`} className="gd-sec">
          <h2 className="gd-sec-head">
            <span className="gd-sec-no">{si + 1}</span>
            {s.emoji && <span className="gd-sec-emoji">{s.emoji}</span>}
            <span>{s.title}</span>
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
          <h2 className="gd-sec-head">
            <span className="gd-sec-no">?</span>
            <span>Hay gặp</span>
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

        </div>
      </div>

      <footer className="gd-end">
        <CheckCircleFilled /> Xong rồi!
        <Button type="primary" size="large" block onClick={() => navigate(next)} style={{ marginTop: 12 }}>
          {isAdmin ? 'Về trang tổng quan' : 'Vào Lịch trực'}
        </Button>
      </footer>
    </div>
  );
}

/**
 * Mục lục: máy tính (màn rộng) = cột dọc cố định bên trái, thấy hết các mục;
 * điện thoại / màn hẹp = thanh ngang vuốt được, có nút ‹ › và lăn chuột cũng cuộn ngang.
 * Mục đang đọc được tô sáng.
 */
function GuideToc({ sections }: { sections: GuideSection[] }) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(sections[0]?.id);
  const [edges, setEdges] = useState({ left: false, right: false });

  const updateEdges = useCallback(() => {
    const el = nav.current;
    if (!el) return;
    const horizontal = el.scrollWidth > el.clientWidth + 2;
    setEdges({ left: horizontal && el.scrollLeft > 4, right: horizontal && el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);

  // Thanh tiêu đề trên cùng của web luôn dính trên cùng → mục lục (và chỗ nhảy tới) phải nằm ngay dưới nó
  useEffect(() => {
    const header = document.querySelector<HTMLElement>('.app-header');
    const root = document.documentElement;
    const apply = () => root.style.setProperty('--gd-top', `${header ? Math.round(header.getBoundingClientRect().height) : 0}px`);
    apply();
    const ro = header ? new ResizeObserver(apply) : null;
    if (header) ro!.observe(header);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--gd-top');
    };
  }, []);

  // Tô sáng mục đang đọc
  useEffect(() => {
    const els = sections.map((s) => document.getElementById(`gd-${s.id}`)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id.slice(3));
      },
      { rootMargin: '-25% 0px -65% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [sections]);

  // Thanh ngang: kéo mục đang đọc vào giữa tầm nhìn
  useEffect(() => {
    const el = nav.current;
    const btn = el?.querySelector<HTMLElement>('.on');
    if (!el || !btn || el.scrollWidth <= el.clientWidth) return;
    el.scrollTo({ left: btn.offsetLeft - el.clientWidth / 2 + btn.clientWidth / 2, behavior: 'smooth' });
  }, [active]);

  // Lăn chuột dọc trên thanh ngang → cuộn ngang (máy tính màn hẹp)
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('scroll', updateEdges, { passive: true });
    window.addEventListener('resize', updateEdges);
    updateEdges();
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('scroll', updateEdges);
      window.removeEventListener('resize', updateEdges);
    };
  }, [updateEdges]);

  const jump = (id: string) => {
    setActive(id);
    document.getElementById(`gd-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const page = (dir: -1 | 1) => nav.current?.scrollBy({ left: dir * nav.current.clientWidth * 0.7, behavior: 'smooth' });

  return (
    <div className="gd-toc-wrap">
      <div className="gd-toc-title">Mục lục</div>
      {edges.left && (
        <button type="button" className="gd-toc-arrow left" onClick={() => page(-1)} aria-label="Mục trước">
          <LeftOutlined />
        </button>
      )}
      <nav ref={nav} className="gd-toc" aria-label="Mục lục">
        {sections.map((s, i) => (
          <button key={s.id + i} type="button" className={active === s.id ? 'on' : undefined} aria-current={active === s.id ? 'true' : undefined} onClick={() => jump(s.id)}>
            <span className="gd-toc-no">{i + 1}</span>
            <span className="gd-toc-text">
              {s.emoji} {s.title}
            </span>
          </button>
        ))}
      </nav>
      {edges.right && (
        <button type="button" className="gd-toc-arrow right" onClick={() => page(1)} aria-label="Mục sau">
          <RightOutlined />
        </button>
      )}
    </div>
  );
}
