import React from 'react';
import { CloseCircleOutlined, StarFilled, StarOutlined } from '@ant-design/icons';
import { t } from '../i18n';
import { getPaletteIcon } from './paletteIcons';

export default function PaletteComponentRow({ item, favorite, highlighted = false, onFavorite, onDrag, removing = false, onRemove, onPreview, onPreviewEnd }) {
    const isImage = item.paletteSource === 'system' || item.paletteSource === 'upload';
    const startDrag = event => {
        if (removing || event.target.closest('button') || !item.moduleJson) {
            event.preventDefault();
            return;
        }
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'copy';
            event.dataTransfer.setData('text/plain', item.moduleName || 'component');
        }
        // Clone the definition so canvas edits cannot mutate a built-in item or favorite.
        const definition = JSON.parse(JSON.stringify(item.moduleJson));
        const originalIcon = item.iconBase64 || 'Images/icon/tpl.png';
        if (onPreviewEnd) onPreviewEnd();
        onDrag(new URL(originalIcon, document.baseURI).href, definition);
    };

    return <div className={`paletteComponentRow itmeOne${isImage ? ' paletteImageRow' : ''}${highlighted ? ' is-selected-match' : ''}`}
        data-palette-id={item.favoriteId || undefined}
        data-palette-highlighted={highlighted ? 'true' : undefined}
        role="listitem" tabIndex={0}
        draggable={!removing} onDragStart={startDrag} title={item.moduleName}
        onMouseEnter={event => { if (isImage && !removing && onPreview) onPreview(event, item); }}
        onMouseLeave={onPreviewEnd}>
        <span className="paletteComponentIconFrame" aria-hidden="true">
            <img className="paletteComponentIcon" src={getPaletteIcon(item)} alt="" draggable={false} />
        </span>
        <span className="paletteComponentName">{item.moduleName}</span>
        <button type="button" draggable={false}
            className={`paletteComponentAction ${removing ? 'removing' : favorite ? 'active' : ''}`}
            data-palette-favorite={removing ? undefined : item.favoriteId}
            aria-pressed={removing ? undefined : Boolean(favorite)}
            aria-label={t(removing ? 'common.delete' : favorite ? 'itemBox.removeFavorite' : 'itemBox.addFavorite')}
            title={t(removing ? 'common.delete' : favorite ? 'itemBox.removeFavorite' : 'itemBox.addFavorite')}
            onClick={event => { event.stopPropagation(); removing ? onRemove(item) : onFavorite(item); }}>
            {removing ? <CloseCircleOutlined /> : favorite ? <StarFilled /> : <StarOutlined />}
        </button>
    </div>;
}
