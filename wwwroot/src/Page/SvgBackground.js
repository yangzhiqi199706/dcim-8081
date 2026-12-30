import React, { useMemo } from 'react';
import { Rect } from 'react-konva';
import useImage from 'use-image';
import { normalizeImageAssetSrc } from '../Assets/imageSource';
import {
  buildTechBackgroundSvgDataUri,
  isTechCanvasBackground,
  parseCanvasTechBackground,
} from './industrialWidgets';

function SvgBackground({ backgroundUrl, width, height, photoTheme = false }) {
  const isTechBg = isTechCanvasBackground(backgroundUrl);
  const techBgUri = useMemo(() => {
    if (!isTechBg) return '';
    return buildTechBackgroundSvgDataUri(parseCanvasTechBackground(backgroundUrl), width, height);
  }, [isTechBg, backgroundUrl, width, height]);
  const normalizedBackgroundUrl = isTechBg ? techBgUri : normalizeImageAssetSrc(backgroundUrl);
  const isSolidColor = !isTechBg && /^#[\da-f]{3,8}$/i.test(normalizedBackgroundUrl);
  const [background] = useImage(isSolidColor ? '' : normalizedBackgroundUrl);

  if (isSolidColor) {// Comment translated to English.
    return (
      <Rect
        x={0}
        y={0}
        zIndex={-10000}
        width={width}
        height={height}
        fill={normalizedBackgroundUrl}
        id="canvasBackground"
        draggable={false}
        >
      </Rect>
    )
  } else {// Comment translated to English.
    let widthRatio = 1, heightRatio = 1;
    if(background !== undefined) {
      widthRatio = width / background.width;
      heightRatio = height / background.height;
    }
    return (
      <Rect
        x={0}
        y={0}
        zIndex={-10000}
        width={width}
        height={height}
        fillPatternImage={background}
        opacity={photoTheme && /(?:^|\/)bodybg\.png(?:[?#]|$)/i.test(backgroundUrl) ? 0.16 : 1}
        fillPatternRepeat={'no-repeat'}
        fillPatternScaleX={widthRatio}
        fillPatternScaleY={heightRatio}
        id="canvasBackground"
        draggable={false}
        >
      </Rect>
    )
  }
}

export default SvgBackground;
