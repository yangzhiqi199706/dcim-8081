import React, { useRef, useState, useMemo, useEffect } from 'react';
import { Image } from 'react-konva';
// gifler will be imported into global window object
import 'gifler';
import PreviewImage from './PreviewImage';
import { isFrameActive, subscribeFrameActivity } from './frameActivity';
import { t } from '../i18n';

const GIF = ({ width, height, imgSRC }) => {
  const imageRef = useRef(null);
  const [gifType, setgifType] = useState(true);
  const canvas = useMemo(() => document.createElement('canvas'), []);

  useEffect(() => {
    let anim = null;
    let cancelled = false;
    setgifType(true);

    const fetchData = async () => {
      try {
        const response = await fetch(imgSRC);
        if (!response || !response.ok) {
          if (!cancelled) setgifType(false);
          return;
        }
        const buffer = await response.arrayBuffer();
        if (cancelled) return;
        const uint8Array = new Uint8Array(buffer);

        // Check if the file has a valid GIF87a/GIF89a header
        if (
          uint8Array.length >= 6
          && uint8Array[0] === 0x47
          && uint8Array[1] === 0x49
          && uint8Array[2] === 0x46
          && uint8Array[3] === 0x38
          && (uint8Array[4] === 0x37 || uint8Array[4] === 0x39)
          && uint8Array[5] === 0x61
        ) {
          if (typeof window === 'undefined' || typeof window.gifler !== 'function') {
            setgifType(false);
            return;
          }
          window.gifler(imgSRC).get((a) => {
            if (cancelled) {
              if (a && typeof a.stop === 'function') a.stop();
              return;
            }
            anim = a;
            anim.onDrawFrame = (ctx, frame) => {
              if (cancelled) {
                if (anim && typeof anim.stop === 'function') anim.stop();
                return;
              }
              ctx.drawImage(frame.buffer, frame.x, frame.y);
              const layer = imageRef.current && imageRef.current.getLayer && imageRef.current.getLayer();
              if (layer && typeof layer.batchDraw === 'function') {
                layer.batchDraw();
              }
              if (!isFrameActive() && anim && typeof anim.stop === 'function') {
                anim.stop();
              }
            };
            anim.animateInCanvas(canvas);
          });
        } else {
          console.log(`${imgSRC} ${t('preview.gifFileCorrupted')}`);
          setgifType(false);
        }
      } catch (error) {
        if (!cancelled) setgifType(false);
      }
    };

    const unsubscribeActivity = subscribeFrameActivity((active) => {
      if (cancelled || !anim) return;
      if (!active) {
        if (typeof anim.stop === 'function') {
          anim.stop();
        }
      } else if (typeof anim.start === 'function' && !anim._running) {
        anim.start();
      }
    });

    if (imgSRC) {
      void fetchData();
    } else {
      setgifType(false);
    }

    return () => {
      cancelled = true;
      unsubscribeActivity();
      if (anim && typeof anim.stop === 'function') {
        anim.stop();
      }
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [imgSRC, canvas]);

  return gifType ? (
    <Image image={canvas} ref={imageRef} width={width} height={height} />
  ) : (
    <PreviewImage width={width} height={height} imgSRC={imgSRC} />
  );
};

export default GIF;
