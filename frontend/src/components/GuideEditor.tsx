import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CameraOutlined,
  DeleteOutlined,
  PictureOutlined,
  PlusOutlined,
  RollbackOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { App, Button, Checkbox, Input, Popconfirm, Space, Tooltip, Typography } from 'antd';
import { useRef, useState } from 'react';
import { del, errorMessage, put } from '../api/client';
import { uploadImage } from '../utils/files';
import type { GuideContent, GuideSection, GuideStep } from '../utils/guideContent';

const { TextArea } = Input;

type Props = { initial: GuideContent; custom: boolean; onDone: () => void };

const move = <T,>(arr: T[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'phan';

/** Trình sửa trang Hướng dẫn (chỉ admin): sửa chữ, đổi / bỏ ảnh, thêm – xoá – đổi thứ tự bước, phần, câu hỏi */
export default function GuideEditor({ initial, custom, onDone }: Props) {
  const { message, modal } = App.useApp();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<GuideContent>(() => structuredClone(initial));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const update = (fn: (d: GuideContent) => GuideContent) => {
    setDraft((d) => fn(structuredClone(d)));
    setDirty(true);
  };
  const setSection = (si: number, patch: Partial<GuideSection>) =>
    update((d) => ({ ...d, sections: d.sections.map((s, i) => (i === si ? { ...s, ...patch } : s)) }));
  const setStep = (si: number, ti: number, patch: Partial<GuideStep>) =>
    setSection(si, { steps: draft.sections[si].steps.map((st, i) => (i === ti ? { ...st, ...patch } : st)) });

  const save = () => {
    let reshow = false;
    modal.confirm({
      title: 'Lưu hướng dẫn?',
      content: (
        <Checkbox onChange={(e) => (reshow = e.target.checked)} style={{ marginTop: 8 }}>
          Tự mở lại hướng dẫn cho <b>tất cả nhân sự</b> ở lần vào web tới (dùng khi có thay đổi quan trọng)
        </Checkbox>
      ),
      okText: 'Lưu',
      onOk: async () => {
        setSaving(true);
        try {
          const sections = draft.sections.map((s) => ({ ...s, id: s.id || slug(s.title) }));
          const res = await put<{ content: GuideContent }>('/settings/guide', { sections, faq: draft.faq, reshow });
          qc.setQueryData(['settings', 'guide'], res);
          message.success(reshow ? 'Đã lưu – nhân sự sẽ thấy lại hướng dẫn khi vào web' : 'Đã lưu hướng dẫn');
          onDone();
        } catch (e) {
          message.error(errorMessage(e));
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const reset = async () => {
    try {
      const res = await del<{ content: null }>('/settings/guide');
      qc.setQueryData(['settings', 'guide'], res);
      message.success('Đã khôi phục hướng dẫn gốc');
      onDone();
    } catch (e) {
      message.error(errorMessage(e));
    }
  };

  const cancel = () => {
    if (!dirty) return onDone();
    modal.confirm({ title: 'Bỏ các thay đổi chưa lưu?', okText: 'Bỏ thay đổi', okButtonProps: { danger: true }, onOk: onDone });
  };

  return (
    <div className="gd gd-edit">
      <div className="gd-edit-bar">
        <div>
          <b>Đang sửa hướng dẫn</b>
          <div className="gd-edit-hint">
            Viết <b>**chữ đậm**</b> bằng 2 dấu sao, <code>`mã`</code> bằng dấu huyền, Enter để xuống dòng.
          </div>
        </div>
        <Space wrap>
          {custom && (
            <Popconfirm title="Khôi phục hướng dẫn gốc?" description="Mất toàn bộ phần đã sửa và ảnh đã tải lên." okText="Khôi phục" onConfirm={reset}>
              <Button icon={<RollbackOutlined />}>Bản gốc</Button>
            </Popconfirm>
          )}
          <Button onClick={cancel}>Huỷ</Button>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
            Lưu
          </Button>
        </Space>
      </div>

      {draft.sections.map((s, si) => (
        <section key={si} className="gd-sec gd-edit-sec">
          <div className="gd-edit-row">
            <span className="gd-sec-no">{si + 1}</span>
            <Input value={s.emoji} onChange={(e) => setSection(si, { emoji: e.target.value })} className="gd-edit-emoji" aria-label="Biểu tượng" maxLength={16} />
            <Input value={s.title} onChange={(e) => setSection(si, { title: e.target.value })} placeholder="Tên phần" maxLength={120} className="gd-edit-title" />
            <ItemTools
              index={si}
              count={draft.sections.length}
              what="phần"
              onMove={(d) => update((x) => ({ ...x, sections: move(x.sections, si, d) }))}
              onDelete={() => update((x) => ({ ...x, sections: x.sections.filter((_, i) => i !== si) }))}
            />
          </div>
          <TextArea value={s.lead} onChange={(e) => setSection(si, { lead: e.target.value })} placeholder="Giới thiệu ngắn cho phần này" autoSize={{ minRows: 1, maxRows: 5 }} maxLength={1500} />

          <ol className="gd-steps" style={{ marginTop: 12 }}>
            {s.steps.map((st, ti) => (
              <li key={ti} className="gd-step gd-edit-step">
                <div className="gd-edit-row">
                  <span className="gd-step-no">{ti + 1}</span>
                  <Input value={st.title} onChange={(e) => setStep(si, ti, { title: e.target.value })} placeholder="Tên bước" maxLength={150} />
                  <ItemTools
                    index={ti}
                    count={s.steps.length}
                    what="bước"
                    onMove={(d) => setSection(si, { steps: move(s.steps, ti, d) })}
                    onDelete={() => setSection(si, { steps: s.steps.filter((_, i) => i !== ti) })}
                  />
                </div>
                <TextArea value={st.body} onChange={(e) => setStep(si, ti, { body: e.target.value })} placeholder="Nội dung" autoSize={{ minRows: 2, maxRows: 10 }} maxLength={3000} />
                <StepImage img={st.img} onChange={(img) => setStep(si, ti, { img })} />
              </li>
            ))}
          </ol>
          <Button type="dashed" icon={<PlusOutlined />} block style={{ marginTop: 10 }} onClick={() => setSection(si, { steps: [...s.steps, { title: '', body: '', img: null }] })}>
            Thêm bước
          </Button>

          <label className="gd-edit-label tip">💡 Mẹo (khung xanh – để trống nếu không cần)</label>
          <TextArea value={s.tip} onChange={(e) => setSection(si, { tip: e.target.value })} autoSize={{ minRows: 1, maxRows: 5 }} maxLength={1500} />
          <label className="gd-edit-label warn">⚠️ Lưu ý (khung vàng – để trống nếu không cần)</label>
          <TextArea value={s.warn} onChange={(e) => setSection(si, { warn: e.target.value })} autoSize={{ minRows: 1, maxRows: 5 }} maxLength={1500} />
        </section>
      ))}

      <Button
        type="dashed"
        size="large"
        icon={<PlusOutlined />}
        block
        style={{ marginTop: 16 }}
        onClick={() =>
          update((d) => ({
            ...d,
            sections: [...d.sections, { id: `phan-${Date.now().toString(36)}`, emoji: '📌', title: '', lead: '', tip: '', warn: '', steps: [{ title: '', body: '', img: null }] }],
          }))
        }
      >
        Thêm phần mới
      </Button>

      <section className="gd-sec gd-edit-sec">
        <h2>
          <span className="gd-sec-no">?</span> Hay gặp
        </h2>
        <div className="gd-faq-edit">
          {draft.faq.map((f, i) => (
            <div key={i} className="gd-step gd-edit-step">
              <div className="gd-edit-row">
                <Input
                  value={f.q}
                  placeholder="Câu hỏi"
                  maxLength={300}
                  onChange={(e) => update((d) => ({ ...d, faq: d.faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)) }))}
                />
                <ItemTools
                  index={i}
                  count={draft.faq.length}
                  what="câu hỏi"
                  onMove={(dir) => update((d) => ({ ...d, faq: move(d.faq, i, dir) }))}
                  onDelete={() => update((d) => ({ ...d, faq: d.faq.filter((_, j) => j !== i) }))}
                />
              </div>
              <TextArea
                value={f.a}
                placeholder="Trả lời"
                autoSize={{ minRows: 1, maxRows: 5 }}
                maxLength={1500}
                onChange={(e) => update((d) => ({ ...d, faq: d.faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) }))}
              />
            </div>
          ))}
        </div>
        <Button type="dashed" icon={<PlusOutlined />} block style={{ marginTop: 10 }} onClick={() => update((d) => ({ ...d, faq: [...d.faq, { q: '', a: '' }] }))}>
          Thêm câu hỏi
        </Button>
      </section>

      <div className="gd-edit-foot">
        <Button onClick={cancel}>Huỷ</Button>
        <Button type="primary" size="large" icon={<SaveOutlined />} loading={saving} onClick={save}>
          Lưu hướng dẫn
        </Button>
      </div>
    </div>
  );
}

function ItemTools({ index, count, what, onMove, onDelete }: { index: number; count: number; what: string; onMove: (d: -1 | 1) => void; onDelete: () => void }) {
  return (
    <Space.Compact className="gd-edit-tools">
      <Tooltip title="Lên trên">
        <Button icon={<ArrowUpOutlined />} disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Đưa ${what} lên trên`} />
      </Tooltip>
      <Tooltip title="Xuống dưới">
        <Button icon={<ArrowDownOutlined />} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Đưa ${what} xuống dưới`} />
      </Tooltip>
      <Popconfirm title={`Xoá ${what} này?`} okText="Xoá" okButtonProps={{ danger: true }} onConfirm={onDelete}>
        <Button danger icon={<DeleteOutlined />} aria-label={`Xoá ${what}`} />
      </Popconfirm>
    </Space.Compact>
  );
}

function StepImage({ img, onChange }: { img: string | null; onChange: (img: string | null) => void }) {
  const { message } = App.useApp();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await uploadImage<{ url: string }>('/settings/guide/image', file);
      onChange(res.url);
    } catch (e) {
      message.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="gd-edit-img">
      <input ref={input} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => pick(e.target.files?.[0])} />
      {img ? <img src={img} alt="" /> : <div className="gd-edit-noimg"><PictureOutlined /></div>}
      <Space direction="vertical" size={6}>
        <Button icon={<CameraOutlined />} loading={busy} onClick={() => input.current?.click()}>
          {img ? 'Đổi ảnh' : 'Thêm ảnh'}
        </Button>
        {img && (
          <Button danger type="text" icon={<DeleteOutlined />} onClick={() => onChange(null)}>
            Bỏ ảnh
          </Button>
        )}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Nên dùng ảnh chụp màn hình điện thoại (dọc)
        </Typography.Text>
      </Space>
    </div>
  );
}
