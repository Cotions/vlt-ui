import CustomEffectFrame from "./CustomEffectFrame.jsx";
import { packParts } from "../lib/packInstall.js";
import { useElementWidth } from "../lib/useElementWidth.js";

// The scene every bank thumbnail shows, at its own size and scaled to the card:
// the background, with a creator card carrying the profile effect over it.
const W = 640;
const H = 280;
const CARD = { x: 36, y: 124, w: 568, h: 132 };

function CreatorCard({ effect, themeVars, w, h, full }) {
  return (
    <div className={`pack-scene-card${full ? " is-full" : ""}`} style={full ? undefined : { left: CARD.x, top: CARD.y, width: w, height: h }}>
      <div className="pfx">
        <CustomEffectFrame
          effect={effect}
          seed="Nova Atelier"
          w={w}
          h={h}
          avoid={{ x1: 0, x2: 230, y1: 0, y2: 104 }}
          themeVars={themeVars}
        />
      </div>
      <div className="pack-scene-id"><span className="pack-scene-pic" /><span className="pack-scene-name" /></div>
    </div>
  );
}

export default function PackCardPreview({ pack, themeVars }) {
  const [ref, width] = useElementWidth();
  const { background, profileEffect } = packParts(pack);
  return (
    <div ref={ref} className="pack-scene-box">
      {width > 0 && (
        <div className="pack-scene" style={{ width: W, height: H, transform: `scale(${width / W})`, ...themeVars }}>
          {background && (
            <div className="pfx">
              <CustomEffectFrame effect={background} seed="app-bg" w={W} h={H} avoid={null} themeVars={themeVars} />
            </div>
          )}
          {profileEffect && (background
            ? <CreatorCard effect={profileEffect} themeVars={themeVars} w={CARD.w} h={CARD.h} />
            : <CreatorCard effect={profileEffect} themeVars={themeVars} w={W} h={H} full />)}
        </div>
      )}
    </div>
  );
}
