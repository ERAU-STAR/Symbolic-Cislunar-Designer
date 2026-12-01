import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// Start screen: logo, STAR Group mark, NSF acknowledgement and author credit (no copyright claim until the
// ownership is settled with the PI / ERAU). Click the logo (or Start) to begin.
import { useState } from 'react';
import { FUNDING } from '../brand';
const asset = (f) => new URL(`brand/${f}`, document.baseURI).toString();
export function Splash({ onStart }) {
    const [nsfLogo, setNsfLogo] = useState(true); // hidden when public/brand/nsf.png is not there
    return (_jsxs("div", { className: "splash", onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ')
            onStart(); }, children: [_jsx("img", { className: "splash-star", src: asset('star.jpg'), alt: "STAR Group" }), _jsx("button", { className: "splash-logo", onClick: onStart, "aria-label": "Start Symbolic Cislunar Designer", children: _jsx("img", { src: asset('logo.png'), alt: "Symbolic Cislunar Designer" }) }), _jsx("div", { className: "splash-sub", children: "Symbolic dynamics for cislunar trajectory design: build a word of regions, map the section, pick a trajectory, design the maneuvers, and compare with flown missions." }), _jsx("button", { className: "primary splash-go", onClick: onStart, children: "Start \u2192" }), _jsxs("div", { className: "splash-foot", children: [_jsxs("div", { className: "splash-nsf", children: [nsfLogo && _jsx("img", { src: asset('nsf.png'), alt: "National Science Foundation", onError: () => setNsfLogo(false) }), _jsx("span", { children: FUNDING })] }), _jsxs("div", { children: ["Developed by ", _jsx("b", { children: "Seur Gi Jo" }), " \u00B7 STAR Group, Embry-Riddle Aeronautical University"] })] })] }));
}
