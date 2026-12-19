'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import AuthModal from './AuthModal';
import TreasureFinale from './TreasureFinale';
import AgileMethodsSection from './AgileMethodsSection';
import FeaturesSection from './FeaturesSection';
const videoScenes = ['Поддержка', 'Закупки', 'Разработка'];
const videoSources = ['/landing/scenario-support.mp4', '/landing/scenario-purchases.mp4', '/landing/scenario-development.mp4'];
const videoGanttStart = 20;
const videoOrderStart = 3.4;
export default function LandingPage() {
    const [showBackToTop, setShowBackToTop] = useState(false);
    const [videoScene, setVideoScene] = useState<number | null>(null);
    const [videoPaused, setVideoPaused] = useState(true);
    const [videoFinished, setVideoFinished] = useState(false);
    const [videoGantt, setVideoGantt] = useState(false);
    const [videoOrdered, setVideoOrdered] = useState(false);
    const [watermarkOpacity, setWatermarkOpacity] = useState(0.015);
    const videoRef = useRef<HTMLVideoElement>(null);
    const initialScene = useRef<number | null>(null);
    const playRequested = useRef(false);
    useEffect(() => {
        const updateScroll = () => setShowBackToTop(window.scrollY > 0);
        updateScroll();
        window.addEventListener('scroll', updateScroll, { passive: true });
        return () => window.removeEventListener('scroll', updateScroll);
    }, []);
    useEffect(() => {
        const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
        initialScene.current ??= Math.floor(Math.random() * videoScenes.length);
        playRequested.current = !preference.matches;
        setVideoScene(initialScene.current);
        const applyPreference = () => {
            if (preference.matches) {
                playRequested.current = false;
                videoRef.current?.pause();
            }
        };
        preference.addEventListener('change', applyPreference);
        return () => {
            preference.removeEventListener('change', applyPreference);
        };
    }, []);
    function syncVideoPosition() {
        const time = videoRef.current?.currentTime ?? 0;
        setWatermarkOpacity(0.015 + 0.985 * Math.pow(Math.max(0, Math.min(1, (time - videoOrderStart) / (videoGanttStart - videoOrderStart))), 1.5));
        setVideoGantt(time >= videoGanttStart);
        setVideoOrdered(time >= videoOrderStart);
    }
    function selectVideoScene(index: number) {
        playRequested.current = true;
        setVideoFinished(false);
        setVideoGantt(false);
        setVideoOrdered(false);
        setWatermarkOpacity(0.015);
        if (videoScene === index) seekVideo(0);
        else setVideoScene(index);
    }
    function startLoadedVideo() {
        syncVideoPosition();
        if (playRequested.current) void videoRef.current?.play().catch(() => { });
    }
    function seekVideo(time: number) {
        const video = videoRef.current;
        if (!video) return;
        playRequested.current = true;
        setVideoFinished(false);
        video.currentTime = time;
        syncVideoPosition();
        void video.play().catch(() => { });
    }
    function toggleVideoPlayback() {
        const video = videoRef.current;
        if (!video) return;
        if (video.paused) {
            if (videoFinished || video.ended) video.currentTime = 0;
            syncVideoPosition();
            playRequested.current = true;
            setVideoFinished(false);
            void video.play().catch(() => { });
        } else {
            playRequested.current = false;
            video.pause();
        }
    }
    return <><link rel="preload" as="image" href="/landing/banknote-rub-5000.webp" /><link rel="preload" as="image" href="/landing/banknote-usd-100.webp" /><div className="crm-landing">
    <header className="wrap"><div className="brand"><a className="logo" href="#"><i><svg width="23" height="23" viewBox="0 0 26 26"><path d="M4 6v14M13 6v8M22 6v11" stroke="white" strokeWidth="5" strokeLinecap="round"></path></svg></i>CRM1</a><a className="nivc" href="https://rcc.msu.ru/"><img src="/landing/nivc-logo.jpg" alt=""/>НИВЦ<br />МГУ</a></div><nav><a href="#tools">Канбан и Scrum</a><a href="#features">Возможности</a></nav><div className="row"><Link href="/?auth=login" scroll={false}>Войти</Link><Link className="btn" href="/?auth=register" scroll={false}>Регистрация</Link></div></header>
    <main><section className="hero" aria-label="Презентация CRM1"><div className="wrap video-wrap">
        <div className="video-controls" role="group" aria-label="Управление презентацией">
            {videoScenes.map((name, index) => <button key={name} type="button" aria-pressed={videoScene === index} aria-controls="landing-video" onClick={() => selectVideoScene(index)}>{name}</button>)}
            <button type="button" aria-pressed={videoGantt} aria-controls="landing-video" onClick={() => seekVideo(videoGantt ? videoOrderStart : videoGanttStart)}>Гант</button>
            <button type="button" className="video-playback" aria-controls="landing-video" onClick={toggleVideoPlayback}><span aria-hidden="true">{videoPaused ? '▶' : 'Ⅱ'}</span> {videoFinished ? 'Повторить' : videoPaused ? 'Продолжить' : 'Пауза'}</button>
        </div>
        <div className="video-area"><div className="video-viewport">
            <video id="landing-video" ref={videoRef} src={videoScene === null ? undefined : videoSources[videoScene]} className="landing-video" width="1100" height="586" muted playsInline preload="metadata" poster="/landing/video-poster.jpg" onLoadedMetadata={startLoadedVideo} onTimeUpdate={syncVideoPosition} onSeeked={syncVideoPosition} onPlay={() => setVideoPaused(false)} onPause={() => setVideoPaused(true)} onEnded={() => { playRequested.current = false; setVideoFinished(true); setVideoPaused(true); }}>Ваш браузер не поддерживает видео. <a href="/landing/crm1-kanban-v3.mp4">Скачать видео</a></video>
            <div className={`video-watermark${videoOrdered ? ' video-watermark-ordered' : ''}${videoGantt ? ' video-watermark-transforming' : ''}`} style={{ opacity: videoOrdered ? (videoGantt ? 1 : watermarkOpacity) : 1 }} aria-hidden="true">{videoOrdered ? 'ПОРЯДОК' : 'ХАОС'}</div>
            {videoGantt && <TreasureFinale />}
        </div></div>
    </div></section>
    <AgileMethodsSection />
    <FeaturesSection />
    <section className="end"><h2>Соберите команду в CRM1</h2><p>Начните с одного заказа. Добавьте коллег, распределите задачи и договоритесь о сроках.</p><Link className="btn" href="/?auth=register" scroll={false}>Зарегистрироваться</Link></section></main><footer className="wrap"><a href="https://rcc.msu.ru/"><img src="/landing/nivc-logo.jpg" alt="НИВЦ"/><div><b>© 2026 НИВЦ МГУ</b><span>Научно-исследовательский вычислительный центр<br />МГУ имени М.В. Ломоносова</span></div></a><Link href="/?auth=login" scroll={false}>Войти</Link></footer>

    {showBackToTop && <button type="button" className="back-to-top" onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })} aria-label="Наверх страницы">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 12 6-6 6 6M12 6v14" /></svg>
        Наверх
    </button>}
    </div><Suspense fallback={null}><AuthModal /></Suspense></>;
}
