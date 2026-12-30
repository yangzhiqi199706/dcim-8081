import React from 'react';
import httpsend from '../Assets/httpsend';
import { t } from '../i18n';
import { isArming } from './armingControl';
export const armingStyle = { isArming };
const num = (v, f = 0) => (Number.isFinite(Number(v)) ? Number(v) : f);
const clamp = (v, min, max, f) => Math.min(max, Math.max(min, num(v, f)));
const copy = (v) => JSON.parse(JSON.stringify(v));
const color = (v, f) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : f);
armingStyle.imageUrl = function (value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (/^Images\//i.test(s)) return '/VIBuilder/' + s;
  if (/^(https?:\/\/|\/(?!\/)|data:image\/)/i.test(s)) return s;
  throw Error(t('arming.invalid'));
};
armingStyle.readAppearance = function (shape) {
  const m = shape.moduleJson,
    children = m.children || [],
    text = (
      children.find((n) => n.className === 'Text' && n.attrs.name === 'myText') ||
      children.find((n) => n.className === 'Text') || { attrs: {} }
    ).attrs;
  const frame = (
    children.find((n) => n.className === 'Rect' && n.attrs.name === 'myShape') ||
    children.find((n) => n.className === 'Rect') || { attrs: {} }
  ).attrs;
  const image = children.find((n) => n.className === 'Image' && n.attrs.name === 'armingBackground');
  const box = (m.attrs && m.attrs.armingAppearance) || {},
    sx = Math.abs(num(shape.scaleX, 1)) || 1,
    sy = Math.abs(num(shape.scaleY, 1)) || 1;
  const width = num(frame.width, num(m.width, 208)) * sx,
    height = num(frame.height, num(m.height, 48)) * sy,
    pad = num(text.padding);
  const left = (num(text.x) + pad) * sx,
    top = (num(text.y) + pad) * sy;
  const right = Math.max(0, width - (num(text.x) + num(text.width, width / sx) - pad) * sx),
    bottom = Math.max(0, height - (num(text.y) + num(text.height, height / sy) - pad) * sy);
  return {
    width,
    height,
    padding: Math.min(left, right, top, bottom),
    paddingTop: top,
    paddingRight: right,
    paddingBottom: bottom,
    paddingLeft: left,
    text: String(text.text == null ? t('arming.label') : text.text),
    fontSize: num(text.fontSize, 20) * sy,
    fontFamily: text.fontFamily || 'Microsoft YaHei',
    textColor: color(text.fill, '#e3fbff'),
    align: text.align || 'center',
    verticalAlign: text.verticalAlign || 'middle',
    backgroundImage: image ? image.attrs.image : box.backgroundImage || '',
    backgroundColor: color(image ? box.backgroundColor : frame.fill, '#103956'),
    borderColor: color(frame.stroke, '#54cbe9'),
    borderWidth: num(frame.strokeWidth, 1.5),
    cornerRadius: num(frame.cornerRadius, 9),
  };
};
armingStyle.updateAppearance = function (shape, patch) {
  if (!armingStyle.isArming(shape)) return shape;
  const previous = armingStyle.readAppearance(shape),
    next = { ...previous, ...patch },
    out = { ...shape, moduleJson: copy(shape.moduleJson) },
    m = out.moduleJson,
    sx = Math.abs(num(out.scaleX, 1)) || 1,
    sy = Math.abs(num(out.scaleY, 1)) || 1;
  const width = clamp(next.width, 1, 10000, previous.width),
    height = clamp(next.height, 1, 10000, previous.height),
    w = width / sx,
    h = height / sy;
  const pads = {};
  for (const side of ['Top', 'Right', 'Bottom', 'Left'])
    pads[side] = clamp(
      Object.prototype.hasOwnProperty.call(patch, 'padding') &&
        !Object.prototype.hasOwnProperty.call(patch, 'padding' + side)
        ? patch.padding
        : next['padding' + side],
      0,
      1000,
      previous['padding' + side],
    );
  const url = armingStyle.imageUrl(next.backgroundImage),
    fill = color(next.backgroundColor, previous.backgroundColor),
    children = m.children || [];
  let frame =
    children.find((n) => n.className === 'Rect' && n.attrs.name === 'myShape') ||
    children.find((n) => n.className === 'Rect');
  let text =
    children.find((n) => n.className === 'Text' && n.attrs.name === 'myText') ||
    children.find((n) => n.className === 'Text');
  if (!frame) {
    frame = { className: 'Rect', attrs: { name: 'myShape' } };
    children.unshift(frame);
  }
  if (!text) {
    text = { className: 'Text', attrs: { name: 'myText' } };
    children.push(text);
  }
  Object.assign(frame.attrs, {
    width: w,
    height: h,
    fill: url ? 'transparent' : fill,
    stroke: color(next.borderColor, previous.borderColor),
    strokeWidth: clamp(next.borderWidth, 0, 100, previous.borderWidth),
    cornerRadius: clamp(next.cornerRadius, 0, 5000, previous.cornerRadius),
  });
  Object.assign(text.attrs, {
    x: pads.Left / sx,
    y: pads.Top / sy,
    width: Math.max(1, width - pads.Left - pads.Right) / sx,
    height: Math.max(1, height - pads.Top - pads.Bottom) / sy,
    padding: 0,
    text: String(next.text),
    fontSize: clamp(next.fontSize, 1, 500, previous.fontSize) / sy,
    fontFamily: String(next.fontFamily || 'Microsoft YaHei').slice(0, 100),
    fill: color(next.textColor, previous.textColor),
    align: ['left', 'center', 'right'].includes(next.align) ? next.align : previous.align,
    verticalAlign: ['top', 'middle', 'bottom'].includes(next.verticalAlign)
      ? next.verticalAlign
      : previous.verticalAlign,
  });
  m.children = children.filter((n) => !(n.className === 'Image' && n.attrs.name === 'armingBackground'));
  if (url)
    m.children.unshift({
      className: 'Image',
      attrs: { name: 'armingBackground', image: url, width: w, height: h },
    });
  m.attrs = m.attrs || {};
  m.attrs.armingAppearance = {
    ...(m.attrs.armingAppearance || {}),
    schema: 1,
    backgroundColor: fill,
    backgroundImage: url,
  };
  m.armingControl = true;
  m.width = w;
  m.height = h;
  out.width = w;
  out.height = h;
  out.armingControl = true;
  // Designer's native image loader uses the first image or src. Other shape props,
  // in particular id/clickEvnt/dataKey and command bindings, are untouched.
  if (url) out.src = url;
  else if (previous.backgroundImage && out.src === previous.backgroundImage) out.src = '/arming-control.svg';
  return out;
};
export function ArmingAppearance(props) {
  const R = React,
    shape = props.shape,
    box = armingStyle.readAppearance(shape),
    signature = JSON.stringify(box),
    [draft, setDraft] = R.useState(box),
    [message, setMessage] = R.useState(''),
    [busy, setBusy] = R.useState(false);
  R.useEffect(() => {
    setDraft(armingStyle.readAppearance(shape));
    setMessage('');
  }, [shape.id, signature]);
  const apply = (patch) => {
    try {
      const unchanged = Object.entries(patch).every(([key, value]) =>
        key === 'padding'
          ? ['Top', 'Right', 'Bottom', 'Left'].every((side) => num(box['padding' + side]) === num(value))
          : String(box[key]) === String(value),
      );
      if (unchanged) return;
      props.onChange(armingStyle.updateAppearance(shape, patch));
      setMessage('');
    } catch (e) {
      setMessage(e.message);
    }
  };
  const field = (name, label, min, max) =>
    R.createElement(
      'div',
      { className: 'attrBox', key: name },
      R.createElement('label', null, label),
      R.createElement('input', {
        type: 'number',
        'aria-label': label,
        min,
        max,
        step: 'any',
        value: draft[name],
        style: { width: 105 },
        onChange: (e) => setDraft({ ...draft, [name]: e.target.value }),
        onBlur: (e) => {
          if (String(e.target.value).trim() && Number.isFinite(Number(e.target.value)))
            apply({ [name]: Number(e.target.value) });
          else setDraft(box);
        },
        onKeyDown: (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
        },
      }),
    );
  const textField = (name, label) =>
    R.createElement(
      'div',
      { className: 'attrBox', key: name },
      R.createElement('label', null, label),
      R.createElement('textarea', {
        'aria-label': label,
        value: draft[name],
        style: { width: 115, minHeight: 55 },
        onChange: (e) => setDraft({ ...draft, [name]: e.target.value }),
        onBlur: () => apply({ [name]: draft[name] }),
      }),
    );
  const select = (name, label, options) =>
    R.createElement(
      'div',
      { className: 'attrBox', key: name },
      R.createElement('label', null, label),
      R.createElement(
        'select',
        { 'aria-label': label, value: box[name], onChange: (e) => apply({ [name]: e.target.value }) },
        options.map(([value, title]) => R.createElement('option', { key: value, value }, title)),
      ),
    );
  const colour = (name, label) =>
    R.createElement(
      'div',
      { className: 'attrBox', key: name },
      R.createElement('label', null, label),
      R.createElement('input', {
        type: 'color',
        'aria-label': label,
        value: box[name],
        onChange: (e) => apply({ [name]: e.target.value }),
      }),
    );
  const upload = async (file) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setMessage(t('arming.size'));
      return;
    }
    setBusy(true);
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await httpsend.getDataLocal('upload', {
        fileName: file.name,
        fileData: data,
        token: localStorage.getItem('token') || localStorage.getItem('wl') || '',
      });
      if (!result || result.code !== 100 || !(result.data && result.data.imgUrl))
        throw Error((result && result.msg) || t('arming.failed'));
      apply({ backgroundImage: armingStyle.imageUrl(result.data.imgUrl) });
    } catch (e) {
      setMessage(e.message || t('arming.failed'));
    } finally {
      setBusy(false);
    }
  };
  return R.createElement(
    'div',
    { className: 'arming-appearance' },
    field('width', t('arming.width'), 1, 10000),
    field('height', t('arming.height'), 1, 10000),
    textField('text', t('arming.text')),
    field('fontSize', t('arming.fontSize'), 1, 500),
    textField('fontFamily', t('arming.family')),
    colour('textColor', t('arming.color')),
    select('align', t('arming.align'), [
      ['left', t('arming.left')],
      ['center', t('arming.center')],
      ['right', t('arming.right')],
    ]),
    select('verticalAlign', t('arming.vertical'), [
      ['top', t('arming.top')],
      ['middle', t('arming.center')],
      ['bottom', t('arming.bottom')],
    ]),
    field('padding', t('arming.padding'), 0, 1000),
    field('paddingTop', t('arming.pt'), 0, 1000),
    field('paddingRight', t('arming.pr'), 0, 1000),
    field('paddingBottom', t('arming.pb'), 0, 1000),
    field('paddingLeft', t('arming.pl'), 0, 1000),
    colour('backgroundColor', t('arming.background')),
    colour('borderColor', t('arming.border')),
    field('borderWidth', t('arming.stroke'), 0, 100),
    field('cornerRadius', t('arming.radius'), 0, 5000),
    R.createElement(
      'div',
      { style: { padding: '8px 5px' } },
      R.createElement('label', null, t('arming.image')),
      R.createElement('textarea', {
        'aria-label': t('arming.url'),
        placeholder: t('arming.placeholder'),
        value: draft.backgroundImage,
        style: { width: '100%', minHeight: 55 },
        onChange: (e) => setDraft({ ...draft, backgroundImage: e.target.value }),
      }),
      R.createElement(
        'div',
        { style: { display: 'flex', gap: 5, flexWrap: 'wrap' } },
        R.createElement(
          'button',
          { type: 'button', disabled: busy, onClick: () => apply({ backgroundImage: draft.backgroundImage }) },
          t('arming.apply'),
        ),
        R.createElement(
          'button',
          { type: 'button', disabled: busy, onClick: () => apply({ backgroundImage: '' }) },
          t('arming.remove'),
        ),
      ),
      R.createElement('input', {
        type: 'file',
        'aria-label': t('arming.upload'),
        accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml',
        disabled: busy,
        style: { maxWidth: '100%', marginTop: 8 },
        onChange: (e) => upload(e.target.files[0]),
      }),
      busy && R.createElement('p', null, t('arming.uploading')),
      box.backgroundImage &&
        R.createElement('img', {
          src: box.backgroundImage,
          alt: t('arming.preview'),
          style: { maxWidth: '100%', maxHeight: 100, marginTop: 8 },
        }),
      R.createElement('p', { style: { fontSize: 11, color: '#a9bace', lineHeight: 1.6 } }, t('arming.hint')),
    ),
    message && R.createElement('p', { role: 'alert', style: { color: '#ffbc9a' } }, message),
  );
}
