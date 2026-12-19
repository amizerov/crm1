import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Currency = 'rub' | 'usd';
const symbol = { rub: '₽', usd: '$' };

function Diamond() {
    return <g stroke="#6eacbc" strokeWidth=".5" strokeLinejoin="round">
        <path d="m-5-1 3-3.5 5 .8L5.5 0 0 5Z" fill="#b7e0e8" />
        <path d="m-5-1 5 6-1-6.5ZM-2-4.5-1-1.5 3-3.7Z" fill="#f2fcff" />
        <path d="M-1-1.5 5.5 0 0 5Z" fill="#85c4d6" />
        <path d="m-5-1 4-.5L0 5 2-1 5.5 0M-2-4.5 2-1 3-3.7" fill="none" stroke="#fff" strokeWidth=".55" />
    </g>;
}

function Coin({ currency, flat = false }: { currency: Currency; flat?: boolean }) {
    return <g transform={flat ? 'scale(1 .46)' : undefined}>
        <circle cy={flat ? 2 : 0} r="5.6" fill="#c68c22" stroke="#aa781c" strokeWidth=".6" />
        <circle r="5.6" fill="#ffdf7b" stroke="#bb8825" strokeWidth=".65" />
        <circle r="4.25" fill="none" stroke="#e9b33c" strokeWidth=".55" />
        <text y="2.5" textAnchor="middle" fill="#a16c17" fontSize="7.6" fontWeight="800">{symbol[currency]}</text>
    </g>;
}

type Point = readonly [number, number];
type Triangle = readonly [Point, Point, Point];

// Map each section of the printed note onto a folded paper surface.
function paperTransform(source: Triangle, target: Triangle) {
    const [s0, s1, s2] = source;
    const [t0, t1, t2] = target;
    const ux = s1[0] - s0[0], uy = s1[1] - s0[1];
    const vx = s2[0] - s0[0], vy = s2[1] - s0[1];
    const dx = t1[0] - t0[0], dy = t1[1] - t0[1];
    const ex = t2[0] - t0[0], ey = t2[1] - t0[1];
    const determinant = ux * vy - uy * vx;
    const a = (dx * vy - ex * uy) / determinant;
    const b = (dy * vy - ey * uy) / determinant;
    const c = (ex * ux - dx * vx) / determinant;
    const d = (ey * ux - dy * vx) / determinant;
    return `matrix(${[a, b, c, d, t0[0] - a * s0[0] - c * s0[1], t0[1] - b * s0[0] - d * s0[1]].map(value => value.toFixed(5)).join(' ')})`;
}

const noteGrid: readonly Point[] = [
    [-28, -12], [-9, -12], [9, -12], [28, -12],
    [-28, 0], [-9, 0], [9, 0], [28, 0],
    [-28, 12], [-9, 12], [9, 12], [28, 12],
];
const noteFacets = [[0, 1, 4], [1, 5, 4], [1, 2, 5], [2, 6, 5], [2, 3, 6], [3, 7, 6], [4, 5, 8], [5, 9, 8], [5, 6, 9], [6, 10, 9], [6, 7, 10], [7, 11, 10]];

function Banknote({ currency, folded = false }: { currency: Currency; folded?: boolean }) {
    const id = useId();
    const crumpled: readonly Point[] = folded ? [
        [-26, -11], [-8, -15], [8, -9], [25, -14],
        [-27, 0], [-7, -1], [9, 4], [26, 0],
        [-24, 13], [-7, 10], [11, 16], [28, 10],
    ] : [
        [-28, -9], [-9, -12], [9, -8], [28, -11],
        [-27, 0], [-8, -2], [10, 2], [27, -1],
        [-26, 12], [-9, 9], [9, 13], [29, 10],
    ];
    const href = `/landing/banknote-${currency === 'usd' ? 'usd-100' : 'rub-5000'}.webp`;
    return <g>
        <defs>
            <image id={`${id}-print`} href={href} x="-28" y="-12" width="56" height="24" preserveAspectRatio="none" />
            {noteFacets.map((vertices, facet) => <clipPath key={facet} id={`${id}-${facet}`}><polygon points={vertices.map(vertex => noteGrid[vertex].join(',')).join(' ')} /></clipPath>)}
        </defs>
        {noteFacets.map((vertices, facet) => {
            const source: Triangle = [noteGrid[vertices[0]], noteGrid[vertices[1]], noteGrid[vertices[2]]];
            const target: Triangle = [crumpled[vertices[0]], crumpled[vertices[1]], crumpled[vertices[2]]];
            return <g key={facet} transform={paperTransform(source, target)}>
                <g clipPath={`url(#${id}-${facet})`}>
                    <use href={`#${id}-print`} />
                    <polygon points={source.map(point => point.join(',')).join(' ')} fill={facet % 3 === 0 ? '#fff9e6' : '#31291e'} opacity={facet % 3 === 0 ? '.13' : facet % 2 ? '.06' : '.19'} />
                </g>
            </g>;
        })}
        <path d={`M${crumpled[1]} ${crumpled[5]} ${crumpled[9]}M${crumpled[2]} ${crumpled[6]} ${crumpled[10]}`} fill="none" stroke="#fff8e4" strokeWidth=".4" opacity=".75" />
        <path d={`M${crumpled[4]} ${crumpled[5]} ${crumpled[6]} ${crumpled[7]}`} fill="none" stroke="#554633" strokeWidth=".35" opacity=".22" />
    </g>;
}

type SpillProps = {
    x: number;
    y: number;
    mouthX: number;
    mouthY: number;
    delay: number;
    angle?: number;
    paper?: boolean;
    children: ReactNode;
};

function Spill({ x, y, mouthX, mouthY, delay, angle = 0, paper = false, children }: SpillProps) {
    return <g transform={`translate(${x} ${y})`}>
        <ellipse className="video-treasure-floor-shadow" cy="2" rx={paper ? 18 : 5} ry={paper ? 2.8 : 1.6} fill="#715b3b" opacity=".14" style={{ animationDelay: `${delay + (paper ? 1.5 : .85)}s` }} />
        <g className={`video-treasure-spilled${paper ? ' video-treasure-paper' : ''}`} style={{ '--spill-x': `${mouthX - x}px`, '--spill-y': `${mouthY - y}px`, animationDelay: `${delay}s` } as CSSProperties}>
            <g transform={`rotate(${angle})`}>{children}</g>
        </g>
    </g>;
}

function TreasureBag({ index, gradientId }: { index: number; gradientId: string }) {
    const mouthId = useId();
    const currency: Currency = index === 2 ? 'usd' : 'rub';
    const gems = index === 1;
    const tilt = [-6, 4, -3][index];
    // The spill starts at the tilted rim, rather than above the bag.
    const leftMouth = index === 0 ? 25 : 39;
    const rightMouth = index === 2 ? 80 : 90;
    return <g transform={`translate(${[203, 478, 753][index]} 364) scale(1.2)`}>
        <defs><clipPath id={mouthId}><ellipse cx="60" cy="10" rx="27" ry="5" /></clipPath></defs>
        <ellipse cx="60" cy="111" rx="50" ry="5" fill="#80561c" opacity=".14" />
        <g className="video-treasure-bag-body">
            <g transform={`rotate(${tilt} 60 105)`}>
                <path d="M42 25 33 8Q46 13 58 10T87 8L78 25C83 36 99 44 102 59L106 73 103 80Q114 101 91 106L70 108Q48 113 31 107L18 104Q6 98 14 84L12 73Q14 53 30 40Z" fill={`url(#${gradientId})`} stroke="#a77b42" strokeWidth="1.5" />
                <path d="m40 30-8 26 12-15-6 28M77 31l9 23-3-15M19 80l11 15-8 5m78-23-9 16 8 7M43 104l9-13-3 15m28-1-8-12 3 15" fill="none" stroke="#956b38" strokeWidth="2" opacity=".35" strokeLinecap="round" />
                <path d="m35 52-9 22m61-18 7 19M34 99l11 4m34-1 10-4" fill="none" stroke="#fff0c8" strokeWidth="2" opacity=".45" strokeLinecap="round" />
                <path d="M19 89Q10 102 32 105" fill="none" stroke="#8d6436" strokeWidth="1" strokeDasharray="2 2" opacity=".6" />
                <g clipPath={`url(#${mouthId})`}>
                    <ellipse cx="60" cy="10" rx="27" ry="5" fill={gems ? '#b7e0e8' : '#e5b641'} />
                    {Array.from({ length: 21 }, (_, item) => <g key={item} transform={`translate(${34 + (item % 7) * 8.5} ${5 + Math.floor(item / 7) * 4}) rotate(${(item * 37) % 80 - 40})`}>
                        {gems ? <Diamond /> : <Coin currency={currency} />}
                    </g>)}
                </g>
                <path d="M34 9Q59 1 86 9" fill="none" stroke="#c59c5d" strokeWidth="1.8" />
                {!gems && <g transform={`translate(${index === 0 ? 64 : 56} 2) rotate(${index === 0 ? -12 : 16}) scale(.67)`}><Banknote currency={currency} folded /></g>}
                {gems
                    ? [[39, 8, 24, .65], [47, 6, -28, .85], [54, 9, 54, .7], [61, 4, 17, .8], [68, 8, -43, .9], [76, 6, 31, .75], [82, 9, -18, .6]].map(([x, y, angle, scale], gem) => <g key={gem} transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}><Diamond /></g>)
                    : [[40, 8, -28], [50, 5, 24], [61, 7, -15], [72, 5, 32], [80, 8, -22]].map(([x, y, angle], coin) => <g key={coin} transform={`translate(${x} ${y}) rotate(${angle})`}><Coin currency={currency} /></g>)}
                {/* The front of the opening hides the lower facets and seats the contents in the cloth. */}
                <path d="M33 8Q59 19 87 8L78 25Q61 30 42 25Z" fill={`url(#${gradientId})`} stroke="#af8247" strokeWidth=".8" />
                <path d="M34 9Q60 20 86 9" fill="none" stroke="#edce8f" strokeWidth="2.3" />
                <path d="M41 25Q60 30 79 25M42 29Q60 34 78 29" fill="none" stroke="#936122" strokeWidth="2.7" strokeLinecap="round" />
                <path d="M30 69Q23 88 34 96M90 69Q97 88 86 96" fill="none" stroke="#ffe49b" strokeWidth="3" strokeLinecap="round" opacity=".55" />
                {gems ? <g transform="translate(60 72) scale(3.1)"><Diamond /></g> : <text x="60" y="87" textAnchor="middle" fill="#99601b" fontSize="49" fontWeight="900">{symbol[currency]}</text>}
            </g>
        </g>
        {gems ? <>
            {[[8, 108, -32, .8], [23, 116, 22, .62], [-10, 119, 68, .7], [104, 110, -18, .85], [118, 121, 37, .65], [38, 122, 114, .55]].map(([x, y, angle, scale], gem) => <Spill key={gem} x={x} y={y} mouthX={x < 60 ? leftMouth : rightMouth} mouthY={10} delay={1.5 + gem * .19} angle={angle}><g transform={`scale(${scale} .6)`}><Diamond /></g></Spill>)}
        </> : <>
            {[[10, 111, 12], [-5, 116, -25], [25, 122, 40], [110, 108, 15], [125, 117, -32]].map(([x, y, angle], coin) => <Spill key={coin} x={x} y={y} mouthX={x < 60 ? leftMouth : rightMouth} mouthY={10} delay={1.3 + coin * .24} angle={angle}><Coin currency={currency} flat /></Spill>)}
            {[[2, 123, -16], [113, 127, 14], [-25, 114, 22]].map(([x, y, angle], note) => <Spill key={note} x={x} y={y} mouthX={x < 60 ? leftMouth : rightMouth} mouthY={10} delay={1.7 + note * .4} paper angle={angle}><g transform="scale(.95 .75)"><Banknote currency={currency} folded={note === 1} /></g></Spill>)}
        </>}
    </g>;
}

function createBurstParticles() {
    return Array.from({ length: 96 }, () => {
        const x = 15 + Math.random() * 70;
        const y = 43 + Math.random() * 12;
        const direction = Math.random() * Math.PI * 2;
        const speed = 20 + Math.random() * 40;
        const vx = Math.cos(direction) * speed;
        const vy = Math.sin(direction) * speed;
        // Distances use viewport width units, so the blast is circular on screen.
        const gravity = 65 + Math.random() * 35;
        const floorDistance = (92 - y) * 560 / 1100;
        const duration = (-vy + Math.sqrt(vy * vy + 2 * gravity * floorDistance)) / gravity;
        const rotation = Math.random() * 360;
        const spin = (Math.random() < .5 ? -1 : 1) * (180 + Math.random() * 900);
        const flip = (Math.random() < .5 ? -1 : 1) * (90 + Math.random() * 540);
        const frames: Keyframe[] = Array.from({ length: 33 }, (_, step) => {
            const progress = step / 32;
            const time = progress * duration;
            return {
                offset: progress,
                opacity: progress > .88 ? (1 - progress) / .12 : 1,
                transform: `translate3d(${vx * time}cqw, ${vy * time + gravity * time * time / 2}cqw, 0) rotate(${rotation + spin * time}deg) rotateY(${flip * time}deg)`,
            };
        });
        return { x, y, duration, frames, kind: Math.floor(Math.random() * 3), size: 1.1 + Math.random() * 1.8, delay: 100 + Math.random() * 60 };
    });
}

export default function TreasureFinale() {
    const gradientId = useId();
    const burstRef = useRef<HTMLDivElement>(null);
    const [particles] = useState(createBurstParticles);
    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const animations = Array.from(burstRef.current?.querySelectorAll<HTMLElement>('.video-treasure-particle') ?? []).map((element, index) => {
            const particle = particles[index];
            return element.animate(particle.frames, { duration: particle.duration * 1000, delay: particle.delay, easing: 'linear', fill: 'both' });
        });
        return () => animations.forEach(animation => animation.cancel());
    }, [particles]);
    return <div ref={burstRef} className="video-treasure-rain" aria-hidden="true">
        <span className="video-treasure-shockwave" />
        {particles.map((particle, index) => <span key={index} className="video-treasure-particle" style={{ left: `${particle.x}%`, top: `${particle.y}%`, fontSize: `${particle.size}cqw` }}>
            {particle.kind === 1
                ? <svg className="video-treasure-diamond" viewBox="-7 -7 14 14"><Diamond /></svg>
                : <span className="video-treasure-coin">{particle.kind === 2 ? '$' : '₽'}</span>}
        </span>)}
        <svg className="video-treasure-scene" viewBox="0 0 1100 560">
            <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2=".3"><stop stopColor="#b98a47" /><stop offset=".22" stopColor="#e8cb8e" /><stop offset=".48" stopColor="#d8b576" /><stop offset=".7" stopColor="#ead09a" /><stop offset="1" stopColor="#aa773c" /></linearGradient></defs>
            {[0, 1, 2].map(index => <TreasureBag key={index} index={index} gradientId={gradientId} />)}
            {/* A few notes travel farther and settle between the bags. */}
            {[[390, 520, 'rub', -12], [438, 507, 'usd', 19], [660, 525, 'rub', 11], [701, 515, 'usd', -21]].map(([x, y, currency, angle], note) => <Spill key={note} x={Number(x)} y={Number(y)} mouthX={currency === 'rub' ? 310 : 850} mouthY={378} delay={2 + note * .23} paper angle={Number(angle)}><g transform="scale(1.05 .8)"><Banknote currency={currency as Currency} folded={note % 2 === 0} /></g></Spill>)}
        </svg>
    </div>;
}
