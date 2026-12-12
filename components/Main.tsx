"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useChatHistory } from "./useChatHistory";
import { Snowflake, Music2, Gift, CalendarDays, MapPin, Users, Mail, Heart, Clock3, Plus, ArrowRight, Send, Lock, Sparkles, LogOut, ChevronLeft, Volume2 } from "lucide-react";

type Registration = { display_name: string; wishlist: string[]; message_to_santa: string | null };

type Props = {
  user: { id: string; email: string } | null;
  profile: Registration | null;
  matched: boolean;
  supabaseConfigured: boolean;
  event: { date: string; location: string; budget: string; description: string; target: number; deadline: string; chatClose: string };
};
type View = "home" | "login" | "register" | "success" | "space-waiting" | "space" | "baby" | "santa";
type NavigationTab = "home" | "registration" | "space" | "baby" | "santa";
const tabByView: Record<View, NavigationTab> = {
  home: "home",
  login: "registration",
  register: "registration",
  success: "registration",
  "space-waiting": "space",
  space: "space",
  baby: "baby",
  santa: "santa",
};
type GiftDetails = { recipientName: string; wishlist: string[]; note: string | null; babyChatId: string; santaChatId: string };
const letterTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh",
});

type Progress = { registered: number; target: number; deadline?: string | null; matched?: boolean };

export default function Main({ user, profile, matched, event, supabaseConfigured }: Props) {
  const supabase = useMemo(() => supabaseConfigured ? supabaseBrowser() : null, [supabaseConfigured]);
  const [savedProfile, setSavedProfile] = useState(profile);
  const [view, setView] = useState<View>(user && !profile ? "register" : "home");
  const [name, setName] = useState(profile?.display_name || "");
  const [wishlist, setWishlist] = useState(() =>
    Array.from({ length: Math.max(3, profile?.wishlist.length ?? 0) }, (_, i) => profile?.wishlist[i] ?? ""),
  );
  const [note, setNote] = useState(profile?.message_to_santa || "");
  const [gift, setGift] = useState<GiftDetails | null>(null);
  const [giftRevealed, setGiftRevealed] = useState(false);
  const [revealedGift, setRevealedGift] = useState<GiftDetails | null>(null);
  const [giftError, setGiftError] = useState(false);
  const [registrationSaved, setRegistrationSaved] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [snowOn, setSnowOn] = useState(true);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const musicButtonRef = useRef<HTMLButtonElement>(null);
  const musicRequested = useRef(false);
  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const previousChatScroll = useRef<{ id: string; height: number }>(null);
  const [snowReady, setSnowReady] = useState(false);
  const [progress, setProgress] = useState<Progress>({ registered: 0, target: event.target });
  const [progressStatus, setProgressStatus] = useState<"loading" | "ready" | "error">("loading");
  const deadlinePassed = Date.now() >= new Date(progress.deadline ?? event.deadline).getTime();
  const eventMatched = matched || progress.matched === true;
  const matchingUnlocked = eventMatched || progress.registered >= progress.target || deadlinePassed;

  useEffect(() => {
    setSnowOn(localStorage.getItem("hk15_snow_enabled") !== "false");
    setSnowReady(true);
  }, []);

  const registered = Boolean(user && savedProfile);
  const activeTab = tabByView[view];
  const activeChat = view === "baby" ? gift?.babyChatId : view === "santa" ? gift?.santaChatId : undefined;
  const { messages, historyError, session: chatSession } = useChatHistory(activeChat, supabase);

  useLayoutEffect(() => {
    const list = chatMessagesRef.current;
    if (!activeChat || !list) {
      previousChatScroll.current = null;
      return;
    }

    const previous = previousChatScroll.current;
    const nearBottom = previous?.id !== activeChat || previous.height - list.clientHeight - list.scrollTop <= 48;
    if (nearBottom) list.scrollTop = list.scrollHeight;
    previousChatScroll.current = { id: activeChat, height: list.scrollHeight };
  }, [activeChat, messages]);

  function navigationState(tab: NavigationTab) {
    const active = activeTab === tab;
    return {
      className: active ? "nav-active" : undefined,
      "aria-current": active ? "page" as const : undefined,
    };
  }

  useEffect(() => {
    if (!registered && view !== "success") return;
    let active = true;
    async function refreshProgress() {
      try {
        const response = await fetch("/api/registration-progress", { cache: "no-store" });
        if (!response.ok) throw new Error("Progress unavailable");
        const data = await response.json();
        if (active) {
          setProgress(previous => ({ ...data, matched: previous.matched || data.matched }));
          setProgressStatus("ready");
        }
      } catch {
        if (active) setProgressStatus("error");
      }
    }

    void refreshProgress();
    const timer = window.setInterval(refreshProgress, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [registered, view]);

  useEffect(() => {
    if (!registered || !eventMatched) return;
    let active = true;
    const revealing = view === "space" && giftRevealed;
    fetch("/api/assignment", { cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("Assignment unavailable");
        return response.json();
      })
      .then((data: GiftDetails) => {
        if (!active) return;
        setGift(data);
        if (revealing) setRevealedGift(data);
      })
      .catch(() => {
        if (!active || !revealing) return;
        setGiftError(true);
        setGiftRevealed(false);
      });
    return () => { active = false; };
  }, [registered, eventMatched, view, giftRevealed]);

  const chatClosed = Date.now() > new Date(event.chatClose).getTime();

  function navigate(next: Exclude<View, "space-waiting">) {
    if (["success", "space", "baby", "santa"].includes(next) && !registered) {
      setView(user ? "register" : "login");
      return;
    }
    if (["baby", "santa"].includes(next) && !eventMatched) {
      setView("space");
      return;
    }
    setError("");
    setRegistrationSaved(false);
    if (view === "space" && next !== "space") {
      setGiftRevealed(false);
      setRevealedGift(null);
      setGiftError(false);
    }
    setView(next === "space" && !matchingUnlocked ? "space-waiting" : next);
    window.scrollTo({ top: 0 });
  }

  function editRegistration() {
    if (!savedProfile) return;
    setName(savedProfile.display_name);
    setWishlist(Array.from(
      { length: Math.max(3, savedProfile.wishlist.length) },
      (_, index) => savedProfile.wishlist[index] ?? "",
    ));
    setNote(savedProfile.message_to_santa ?? "");
    navigate("register");
  }

  async function signIn() {
    setError("");
    if (!supabase) { setError("Google sign-in is not configured yet. Add the Supabase URL and anon key to .env.local, then restart the app."); return; }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` }
    });
    if (error) setError(error.message);
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  async function submitRegistration(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const wishes = wishlist.map(wish => wish.trim()).filter(Boolean);
    setBusy(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, wishlist: wishes, note })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save your registration.");
      setSavedProfile(data.profile);
      if (data.matched) setProgress(previous => ({ ...previous, matched: true }));
      setRegistrationSaved(true);
      setView("success");
      window.scrollTo({ top: 0 });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function openChat(which: "baby" | "santa") {
    const id = which === "baby" ? gift?.babyChatId : gift?.santaChatId;
    if (!id) return;
    if (which !== view) {
      setDraft("");
      setSendError(null);
    }
    navigate(which);
  }

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const session = chatSession.current;
    if (!supabase || !session || session.id !== activeChat || !draft.trim() || busy || chatClosed) return;
    setBusy(true);
    setSendError(null);
    try {
      const { data, error } = await supabase.rpc("send_chat_message", {
        p_chat: activeChat,
        p_content: draft.trim(),
      });
      if (error) throw new Error(error.message || "Message could not be sent.");
      if (chatSession.current === session) {
        setDraft(current => current === draft ? "" : current);
        session.addSentMessage(data);
      }
    } catch (error) {
      if (chatSession.current === session) {
        setSendError(error instanceof Error ? error.message : "Message could not be sent.");
      }
    } finally {
      setBusy(false);
    }
  }

  function toggleSnow() {
    setSnowOn(v => {
      localStorage.setItem("hk15_snow_enabled", String(!v));
      return !v;
    });
  }

  function handleMusicError() {
    musicRequested.current = false;
    setMusicPlaying(false);
    setAudioError(true);
  }

  async function playMusic(audio: HTMLAudioElement, onBlocked?: () => void) {
    try {
      await audio.play();
    } catch (error) {
      if (onBlocked && error instanceof DOMException && error.name === "NotAllowedError") {
        onBlocked();
        return;
      }
      if (musicRequested.current && !(error instanceof DOMException && error.name === "AbortError")) {
        handleMusicError();
      }
    }
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const controller = new AbortController();
    const { signal } = controller;

    function retry(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent && (event.repeat || event.key === "Escape" || event.metaKey || event.ctrlKey || event.altKey)) return;
      controller.abort();
      // The music button handles its own click, including keyboard activation.
      if (musicButtonRef.current?.contains(event.target as Node) || !audio || audio.error) return;
      musicRequested.current = true;
      void playMusic(audio);
    }

    musicRequested.current = true;
    void playMusic(audio, () => {
      if (signal.aborted || !musicRequested.current) return;
      musicRequested.current = false;
      window.addEventListener("click", retry, { signal });
      window.addEventListener("keydown", retry, { signal });
    });
    return () => controller.abort();
  }, []);

  function toggleMusic() {
    const audio = audioRef.current;
    if (!audio) return;

    if (musicRequested.current) {
      musicRequested.current = false;
      setMusicPlaying(false);
      audio.pause();
      return;
    }

    setAudioError(false);
    if (audio.error) audio.load();
    musicRequested.current = true;
    void playMusic(audio);
  }

  return (
    <div className={`site ${snowReady && snowOn ? "" : "snow-disabled"}`}>
      {snowReady && snowOn && <div className="snow-layer" aria-hidden="true">{Array.from({ length: 36 }, (_, i) => <i key={i} className={`flake ${i % 5 === 0 ? "flake-large" : ""}`} style={{ left: `${(i * 37.71) % 100}%`, animationDelay: `${-((i * 1.73) % 22)}s`, animationDuration: `${7 + ((i * 2.17) % 14)}s`, opacity: 0.35 + ((i * 0.13) % 0.6), ["--flake-size"]: `${2 + ((i * 0.37) % (i % 5 === 0 ? 5 : 3))}px` } as React.CSSProperties} />)}</div>}
      <header className="topbar">
        <button className="brand" onClick={() => navigate("home")} aria-label="Go to Home">
          <span className="brand-seal"><Gift size={21} /></span>
          <span><strong>HK15 Christmas</strong><small>ĐÀ LẠT · 2026</small></span>
        </button>
        <nav className="navigation" aria-label="Main navigation">
          <button {...navigationState("home")} onClick={() => navigate("home")}>Home</button>
          <button {...navigationState("registration")} onClick={() => navigate(user ? (registered ? "success" : "register") : "login")}>My Registration</button>
          {registered && <>
            <button {...navigationState("space")} onClick={() => navigate("space")}>My Space</button>
            {eventMatched && gift && <>
              <button {...navigationState("baby")} onClick={() => openChat("baby")}>My Great Baby</button>
              <button {...navigationState("santa")} onClick={() => openChat("santa")}>My Secret Santa</button>
            </>}
          </>}
        </nav>
        <div className="site-controls">
          <button className={`icon-control ${snowOn ? "control-active" : ""}`} onClick={toggleSnow} aria-label={snowOn ? "Turn snowfall off" : "Turn snowfall on"} aria-pressed={snowOn} title={snowOn ? "Turn snowfall off" : "Turn snowfall on"}><Snowflake size={20}/></button>
          <button
            ref={musicButtonRef}
            type="button"
            className={`icon-control ${musicPlaying ? "control-active" : ""}`}
            onClick={toggleMusic}
            aria-label="Background music"
            aria-pressed={musicPlaying}
            title={musicPlaying ? "Pause music" : "Play music"}
          >
            <Music2 size={20} aria-hidden="true"/>
          </button>
          <audio
            ref={audioRef}
            src="/audio/hk15-christmas-buble.mp3"
            preload="none"
            onPlaying={() => setMusicPlaying(musicRequested.current)}
            onPause={({ currentTarget }) => {
              if (!currentTarget.ended && currentTarget.paused) {
                musicRequested.current = false;
                setMusicPlaying(false);
              }
            }}
            onEnded={({ currentTarget }) => {
              if (musicRequested.current) {
                currentTarget.currentTime = 0;
                void playMusic(currentTarget);
              }
            }}
            onError={handleMusicError}
          />
          {user && <button className="icon-control signout" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>}
        </div>
      </header>

      {audioError && <div className="audio-toast" role="status">
        <Volume2 size={14} aria-hidden="true"/> Couldn’t play the music. Press the music button to try again.
        <button onClick={() => setAudioError(false)} aria-label="Dismiss">×</button>
      </div>}

      <main className={`main-content ${view === "home" ? "home-content" : "inner-content"}`}>
        {view === "home" && <section className="home-view">
          <div className="hero">
            <picture className="hero-photo">
              <source media="(max-width: 600px)" srcSet="/hk15-invitation-800.webp" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/hk15-invitation-1600.webp" alt="HK15 classmates gathered together at night" fetchPriority="high" />
            </picture>
            <div className="hero-copy">
              <div className="eyebrow">HK15 · CHRISTMAS REUNION 2026</div>
              <h1>A Little Christmas <em>Magic Is Coming...</em></h1>
              <p className="hero-lead">From the school days to this little Christmas reunion.</p>
              <p>Seven years after we said goodbye to our school days, life has carried us to different cities and different chapters. Yet somehow, when we come together, it still feels a little like those days under the same old tree. This December, {event.target} of our HK15 friends are making one more memory in Đà Lạt.</p>
              <p>Not all 32 of us can be there this time, but every shared laugh, familiar face, and little surprise carries a piece of the whole class.</p>
              <button className="primary-button" onClick={() => navigate(user ? (savedProfile ? (matchingUnlocked ? "space" : "success") : "register") : "login")}><Gift size={16}/> Join the HK15 Christmas circle <ArrowRight size={16}/></button>
              <p className="deadline"><Clock3 size={14}/> A little surprise is waiting. Register by <b>December 12, 2026.</b></p>
            </div>
            <span className="hero-stamp">✧ WITH LOVE, FROM HK15</span>
          </div>
          <div className="event-facts">
            <div className="fact"><CalendarDays/><label>WHEN</label><strong>December 19, 2026</strong><small>Saturday evening</small></div>
            <div className="fact"><MapPin/><label>WHERE</label><strong>Nhà Rum Rôn</strong><small>15A/2 Lê Hồng Phong, Phường 4, Đà Lạt, Lâm Đồng</small></div>
            <div className="fact"><Gift/><label>GIFT BUDGET</label><strong>100,000 VND</strong><small>Small gifts, big feelings.</small></div>
            <div className="fact"><Users/><label>THE CREW</label><strong>{event.target} of 32</strong><small>Not everyone, but all heart.</small></div>
          </div>
          <div className="steps-heading"><span>✧</span><h2>Same old us, a little Christmas magic.</h2><p>A little catch-up, a little mystery, and one more memory for HK15.</p></div>
          <div className="steps-grid">
            <article className="step-card"><div><Mail/></div><h3>Get in the circle</h3><p>Leave a wish and join our little Christmas tradition.</p></article>
            <article className="step-card"><div><Gift/></div><h3>A little mystery</h3><p>Find your match and keep the surprise a secret.</p></article>
            <article className="step-card"><div><Heart/></div><h3>One more memory</h3><p>Good friends, little gifts, and a night to remember.</p></article>
          </div>
        </section>}

        {view === "login" && <section className="screen center-screen login-screen">
          <div className="seal"><Gift/></div>
          <div className="eyebrow">YOUR HK15 CHRISTMAS ACCOUNT</div>
          <h1>Come join the circle</h1>
          <p className="lead">One little sign-in, and you’re on your way to a cozy reunion.</p>
          {!supabaseConfigured && <p className="setup-message">Google sign-in is unavailable in this preview.</p>}
          {error && <p role="alert" className="error-message">{error}</p>}
          <button className="primary-button google-button full-button" onClick={signIn}>
            <svg viewBox="0 0 48 48" width="19" height="19" aria-hidden="true">
              <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.5 6.1-8.7 6.1-14.8Z"/>
              <path fill="#34A853" d="M24 44c5.5 0 10.2-1.8 13.5-4.7l-6.6-5c-1.8 1.2-4.2 2-6.9 2-5.3 0-9.9-3.6-11.5-8.4H5.7V33A20 20 0 0 0 24 44Z"/>
              <path fill="#FBBC05" d="M12.5 27.9a12 12 0 0 1 0-7.8v-5H5.7a20 20 0 0 0 0 17.9z"/>
              <path fill="#EA4335" d="M24 11.7c3 0 5.6 1 7.8 3l5.8-5.7A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.7 15.1l6.8 5A12 12 0 0 1 24 11.7Z"/>
            </svg>
            Continue with Google
          </button>
          <button className="text-button" onClick={() => navigate("home")}><ChevronLeft size={15}/> Back to the invitation</button>
        </section>}

        {view === "register" && <section className="screen registration-screen">
          <div className="center-screen">
            <div className="seal"><Mail/></div><div className="eyebrow">A LITTLE NOTE FROM YOU</div>
            <h1>{registered ? "Edit your Christmas wish list" : "Write your Christmas wish list"}</h1>
            <p className="lead">Help your Secret Santa find a little surprise you’ll love.</p>
          </div>
          {user && <p className="signed-in-note">Signed in as {user.email}</p>}
          <form onSubmit={submitRegistration}>
            <div className="form-field">
              <label htmlFor="display-name">Display name <span>Required</span></label>
              <input id="display-name" required maxLength={60} autoComplete="nickname"
                readOnly={registered && eventMatched}
                aria-describedby={registered && eventMatched ? "locked-name-help" : undefined}
                value={registered && eventMatched && savedProfile ? savedProfile.display_name : name}
                onChange={e => setName(e.target.value)} placeholder="Your name or nickname"/>
              {registered && eventMatched && <small id="locked-name-help" className="field-hint">Your display name is locked after matching.</small>}
            </div>
            <fieldset className="form-field wishlist-field">
              <legend>My little wishes <span>Optional</span></legend>
              <p id="wishlist-help" className="field-hint">Add up to five wishes for your Secret Santa.</p>
              <div className="wish-fields">
                {wishlist.map((wish, index) => <div className="wish-row" key={index}>
                  <label htmlFor={`wish-${index}`}><span aria-hidden="true">{index + 1}</span><span className="visually-hidden">Wish {index + 1}</span></label>
                  <input id={`wish-${index}`} aria-describedby="wishlist-help" value={wish} onChange={e => {
                    const value = e.target.value;
                    setWishlist(previous => previous.map((entry, position) => index === position ? value : entry));
                  }} placeholder={`A cozy wish #${index + 1}`}/>
                </div>)}
                {wishlist.length < 5 && <button className="add-wish" type="button" onClick={() => setWishlist(previous => [...previous, ""])}><Plus size={15}/> Add another wish</button>}
              </div>
            </fieldset>
            <div className="form-field">
              <label htmlFor="santa-note">A little note to your Secret Santa <span>Optional</span></label>
              <textarea id="santa-note" value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="Dear Santa, tell me why one-sided love has to make us cry?"/>
              <div className="char-count">{note.length} / 1,000 characters</div>
            </div>
            {error && <p role="alert" className="error-message">{error}</p>}
            <button className="primary-button full-button" disabled={busy}>{busy ? "Saving…" : registered ? "Save changes" : "Join the circle"} <ArrowRight size={16}/></button>
            {registered && <button className="text-button centered-button" type="button" onClick={() => navigate("success")} disabled={busy}>Cancel</button>}
          </form>
        </section>}

        {(view === "success" || view === "space-waiting") && savedProfile && <section className="screen center-screen progress-screen">
          <div className="seal"><Sparkles/></div><div className="eyebrow">A LITTLE CHRISTMAS PROMISE</div>
          <h1>You’re on the list!</h1>
          <p className="lead" role="status">{registrationSaved ? "Your Christmas wish list has been saved." : "Here’s the Christmas wish list you sent."}</p>
          <dl className="registration-summary" aria-label="Your submitted Christmas wish list">
            <dt>Display name</dt>
            <dd>{savedProfile.display_name}</dd>
            <dt>My little wishes</dt>
            <dd>{savedProfile.wishlist.length ? <ol>{savedProfile.wishlist.map((wish, index) => <li key={index}>{wish}</li>)}</ol> : "No wishes added."}</dd>
            <dt>A little note to your Secret Santa</dt>
            <dd>{savedProfile.message_to_santa || "No note added."}</dd>
          </dl>
          <button type="button" className="primary-button full-button edit-registration" onClick={editRegistration}>Edit wish list</button>
          <div className="progress-card">
            <div className="progress-label"><b>The Christmas circle</b><span>{progressStatus === "ready" ? `${progress.registered}/${progress.target} registered` : progressStatus === "loading" ? "Checking…" : "Count unavailable"}</span></div>
            {progressStatus === "ready" && <progress aria-label="Registrations" value={progress.registered} max={progress.target}/>}
          </div>
          {matchingUnlocked ? <button className="primary-button full-button" onClick={() => navigate("space")}>Continue to My Space <ArrowRight size={16}/></button> : <p className="small-note">My Space opens when the circle is full or registration closes on December 12.</p>}
        </section>}

        {view === "space" && matchingUnlocked && <section className="screen center-screen space-screen">
          <div className="seal"><Gift/></div><div className="eyebrow">YOUR HK15 CHRISTMAS SPACE</div>
          <h1>Merry Christmas, {savedProfile?.display_name || "friend"}!</h1>
          <p className="lead">A little surprise from your old friends, wrapped with love.</p>
          <div className="gift-card">
            {eventMatched && revealedGift ? <>
              <div className="eyebrow">YOUR GIFT IS FOR</div>
              <h2 className="recipient-name">{revealedGift.recipientName}</h2>
              <div className="gift-divider" aria-hidden="true">✧</div>
              <div className="gift-details">
                <h3>Their little wishlist</h3>
                {revealedGift.wishlist?.length ? <ul>{revealedGift.wishlist.map((wish, index) => <li key={index}>{wish}</li>)}</ul> : <p>They haven’t shared a wishlist. A little surprise is welcome.</p>}
                {revealedGift.note && <><h3>A note for you</h3><p>{revealedGift.note}</p></>}
              </div>
            </> : <>
              <Gift className="wrapped-gift" size={48} aria-hidden="true"/>
              <h2>{eventMatched && gift ? "Your Christmas surprise is ready!" : "Your match is wrapped and waiting."}</h2>
              <p>{eventMatched && gift ? "Open your Secret Santa card to see who you’ll surprise." : "Your surprise will appear here once the draw is complete."}</p>
              {eventMatched && gift && <button className="primary-button reveal-button" disabled={giftRevealed && !giftError} onClick={() => {
                setGiftError(false);
                setGiftRevealed(true);
              }}>{giftRevealed && !giftError ? "Opening…" : "Reveal my Secret Santa card"} <ArrowRight size={16}/></button>}
              {giftError && <p role="alert">Couldn’t open your card. Please try again.</p>}
            </>}
          </div>
          <p className="budget-line"><Gift size={15}/> Keep gifts at or under <b>{event.budget}</b></p>
          {eventMatched && gift && <button className="primary-button full-button" onClick={() => openChat("baby")}><Mail size={16}/> Open my Christmas letters <ArrowRight size={16}/></button>}
        </section>}

        {(view === "baby" || view === "santa") && <section className="screen chat-screen">
          <div className="center-screen">
            <div className="seal"><Mail/></div><div className="eyebrow">THE ANONYMOUS POSTBOX</div>
            <h1>{view === "baby" ? "My Great Baby" : "My Secret Santa"}</h1>
            <p className="lead">{view === "baby"
              ? "You’re messaging your giftee as their Secret Santa. They don’t know it’s you, so don’t give it away!"
              : "This is your Secret Santa. You don’t know who they are, and their name stays hidden."}</p>
          </div>
          <div className="chat-panel">
            <div className="chat-deadline"><Clock3 size={16}/> Chat closes at the end of December 19, 2026 (Đà Lạt time).</div>
            <div className="chat-messages" role="log" aria-label="Christmas letters" tabIndex={0} ref={chatMessagesRef}>
              {messages?.length ? messages.map(letter => <div key={letter.id} className={`message-bubble ${letter.mine ? "mine" : ""}`}>
                <span className="visually-hidden">{letter.mine ? "You: " : "Anonymous: "}</span>{letter.content}
                <time dateTime={letter.createdAt}>{letterTime.format(new Date(letter.createdAt))}</time>
              </div>) : <div className="empty-chat">
                <Mail size={24}/><h3>{messages ? "No letters yet" : historyError ? "Letters unavailable" : "Loading letters…"}</h3>
                {messages && <p>Send the first note with a little Christmas cheer.</p>}
              </div>}
            </div>
          </div>
          {chatClosed ? <div className="chat-closed"><Lock size={15}/> This chat is read-only. You can still read your letters.</div> : <form className="message-composer" onSubmit={sendMessage}>
            <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} placeholder="Write a little note…" aria-label="Write an anonymous message"/>
            <button disabled={busy || !draft.trim()} aria-label="Send message"><Send size={18}/></button>
          </form>}
          {(sendError || historyError) && <p className="error-message" role="alert">{sendError || historyError}</p>}
          <p className="privacy-note"><Lock size={14}/> Messages are anonymous. Please avoid sharing personal details.</p>
          <button className="text-button centered-button" onClick={() => navigate("space")}><ChevronLeft size={15}/> Back to My Space</button>
        </section>}
      </main>
      <footer className="site-footer">♡ &nbsp; Made for a little Christmas night in Đà Lạt. &nbsp; · &nbsp; HK15, always.</footer>
    </div>
  );
}
