"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Snowflake, Music2, Gift, CalendarDays, MapPin, Users, Mail, Heart, Clock3, ArrowRight, Send, Lock, Sparkles, LogOut, ChevronLeft, Pause, Play, Volume2 } from "lucide-react";

type Props = {
  user: { id: string; email: string } | null;
  profile: { display_name: string; wishlist: string[]; message_to_santa: string | null } | null;
  matched: boolean;
  supabaseConfigured: boolean;
  event: { date: string; location: string; budget: string; description: string; target: number; deadline: string; chatClose: string };
};
type View = "home" | "login" | "register" | "success" | "space" | "baby" | "santa";
type Progress = { registered: number; target: number; deadline?: string | null; matched?: boolean };

export default function Main({ user, profile, matched, event, supabaseConfigured }: Props) {
  const supabase = useMemo(() => supabaseConfigured ? supabaseBrowser() : null, [supabaseConfigured]);
  const [savedProfile, setSavedProfile] = useState(profile);
  const [view, setView] = useState<View>(user && !profile ? "register" : "home");
  const [name, setName] = useState(profile?.display_name || "");
  const [wishlist, setWishlist] = useState((profile?.wishlist || []).join("\n"));
  const [note, setNote] = useState(profile?.message_to_santa || "");
  const [gift, setGift] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [snowOn, setSnowOn] = useState(true);
  const [musicName, setMusicName] = useState("");
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioStatus, setAudioStatus] = useState("");
  const [snowReady, setSnowReady] = useState(false);
  const [progress, setProgress] = useState<Progress>({ registered: 0, target: event.target });
  const [progressLoading, setProgressLoading] = useState(false);
  const deadlinePassed = Date.now() >= new Date(progress.deadline ?? event.deadline).getTime();
  const eventMatched = matched || progress.matched === true;
  const matchingUnlocked = eventMatched || progress.registered >= progress.target || deadlinePassed;

  useEffect(() => {
    setSnowOn(localStorage.getItem("hk15_snow_enabled") !== "false");
    setSnowReady(true);
  }, []);

  const registered = Boolean(user && savedProfile);

  useEffect(() => {
    if (!registered && view !== "success") return;
    let active = true;
    async function refreshProgress() {
      try {
        const response = await fetch("/api/registration-progress", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (active) setProgress(data);
      } finally {
        if (active) setProgressLoading(false);
      }
    }

    setProgressLoading(true);
    const refresh = () => { void refreshProgress().catch(() => {}); };
    refresh();
    const timer = window.setInterval(refresh, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [registered, view]);

  useEffect(() => {
    if (!registered || !eventMatched) return;
    let active = true;
    fetch("/api/assignment")
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (active && data) setGift(data); })
      .catch(() => {});
    return () => { active = false; };
  }, [registered, eventMatched]);

  const chatClosed = Date.now() > new Date(event.chatClose).getTime();

  function navigate(next: View) {
    if (["success", "space", "baby", "santa"].includes(next) && !registered) {
      setView(user ? "register" : "login");
      return;
    }
    if (next === "space" && !matchingUnlocked) {
      setView("success");
      return;
    }
    if (["baby", "santa"].includes(next) && !eventMatched) {
      setView("space");
      return;
    }
    setError("");
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    setError("");
    const wishes = wishlist.split("\n").map(x => x.trim()).filter(Boolean);
    if (wishes.length > 5) {
      setError("Wishlist can contain up to five wishes, one per line.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, wishlist: wishes, note })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save your registration.");
      setSavedProfile({ display_name: name.trim(), wishlist: wishes, message_to_santa: note.trim() || null });
      setView("success");
    } catch (e: any) {
      setError(e.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function loadChat(which: "baby" | "santa") {
    const id = which === "baby" ? gift?.babyChatId : gift?.santaChatId;
    if (!id) return;
    const res = await fetch(`/api/chat/${id}`);
    const data = await res.json();
    if (res.ok) setMessages(data.messages || []);
    else setError(data.error || "Unable to load messages.");
  }

  async function openChat(which: "baby" | "santa") {
    setMessages([]);
    setView(which);
    await loadChat(which);
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const id = view === "baby" ? gift?.babyChatId : gift?.santaChatId;
    if (!id || !draft.trim()) return;
    setError("");
    const res = await fetch(`/api/chat/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: draft.trim() })
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Message could not be sent.");
      return;
    }
    setDraft("");
    await loadChat(view as "baby" | "santa");
  }

  function toggleSnow() {
    setSnowOn(v => {
      localStorage.setItem("hk15_snow_enabled", String(!v));
      return !v;
    });
  }

  function chooseMusic(file?: File) {
    if (!file) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const url = URL.createObjectURL(file);
    setAudioUrl(url);
    setMusicName(file.name);
    setMusicPlaying(false);
    setAudioStatus("Music selected. Press the music icon again to play.");
  }

  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!audioUrl || !audioRef.current) return;
    audioRef.current.src = audioUrl;
    audioRef.current.loop = true;
  }, [audioUrl]);

  async function toggleMusic() {
    const audioElement = audioRef.current;
    if (!audioElement) return;
    if (!audioUrl) {
      document.getElementById("music-file-input")?.click();
      return;
    }
    if (audioElement.paused) {
      try {
        await audioElement.play();
        setMusicPlaying(true);
        setAudioStatus(`Now playing: ${musicName}`);
      } catch {
        setAudioStatus("Your browser could not play this file. Please select another audio file.");
      }
    } else {
      audioElement.pause();
      setMusicPlaying(false);
      setAudioStatus("Music paused.");
    }
  }

  return (
    <div className={`site ${snowReady && snowOn ? "" : "snow-disabled"}`}>
      {snowReady && snowOn && <div className="snow-layer" aria-hidden="true">{Array.from({ length: 115 }, (_, i) => <i key={i} className={`flake ${i % 5 === 0 ? "flake-large" : ""}`} style={{ left: `${(i * 37.71) % 100}%`, animationDelay: `${-((i * 1.73) % 22)}s`, animationDuration: `${7 + ((i * 2.17) % 14)}s`, opacity: 0.35 + ((i * 0.13) % 0.6), ["--flake-size" as any]: `${2 + ((i * 0.37) % (i % 5 === 0 ? 5 : 3))}px` }} />)}</div>}
      <header className="topbar">
        <button className="brand" onClick={() => navigate("home")} aria-label="Go to Home">
          <span className="brand-seal"><Gift size={21} /></span>
          <span><strong>HK15 Christmas</strong><small>ĐÀ LẠT · 2026</small></span>
        </button>
        <nav className="navigation" aria-label="Main navigation">
          <button className={view === "home" ? "nav-active" : ""} onClick={() => navigate("home")}>Home</button>
          <button className={["login", "register", "success"].includes(view) ? "nav-active" : ""} onClick={() => navigate(user ? (savedProfile ? (matchingUnlocked ? "space" : "success") : "register") : "login")}>My Registration</button>
          {registered && <>
            <button className={view === "space" || view === "success" ? "nav-active" : ""} onClick={() => navigate(matchingUnlocked ? "space" : "success")}>My Space</button>
            {eventMatched && gift && <><button className={view === "baby" ? "nav-active" : ""} onClick={() => openChat("baby")}>My Great Baby</button><button className={view === "santa" ? "nav-active" : ""} onClick={() => openChat("santa")}>My Secret Santa</button></>}
          </>}
        </nav>
        <div className="site-controls">
          <button className={`icon-control ${snowOn ? "control-active" : ""}`} onClick={toggleSnow} aria-label={snowOn ? "Turn snowfall off" : "Turn snowfall on"} title={snowOn ? "Turn snowfall off" : "Turn snowfall on"}><Snowflake size={20}/></button>
          <button className={`icon-control ${musicPlaying ? "control-active" : ""}`} onClick={toggleMusic} aria-label={musicPlaying ? "Pause music" : "Add or play music"} title={musicPlaying ? "Pause music" : "Add or play music"}><Music2 size={20}/></button>
          <input id="music-file-input" className="visually-hidden" type="file" accept="audio/*" onChange={e => chooseMusic(e.target.files?.[0])}/>
          <audio ref={audioRef} />
          {user && <button className="icon-control signout" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>}
        </div>
      </header>

      {audioStatus && <div className="audio-toast" role="status"><Volume2 size={14}/>{audioStatus}<button onClick={() => setAudioStatus("")} aria-label="Dismiss">×</button></div>}

      <main className="main-content">
        {view === "home" && <section className="home-view">
          <div className="hero">
            <div className="hero-copy">
              <div className="eyebrow">HK15 · CHRISTMAS REUNION 2026</div>
              <h1>A Little Christmas <em>Magic Is Coming...</em></h1>
              <h3>From the school days to this little Christmas reunion.</h3>
              <p>Seven years after we said goodbye to our school days, life has carried us to different cities and different chapters. Yet somehow, when we come together, it still feels a little like those days under the same old tree. This December, 11 of our HK15 friends are making one more memory in Đà Lạt.</p>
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
            <div className="fact"><Users/><label>THE CREW</label><strong>11 of 32</strong><small>Not everyone, but all heart.</small></div>
          </div>
          <div className="steps-heading"><span>✧</span><h2>Seven years later, still our kind of magic.</h2><p>A little catch-up, a little mystery, and one more memory for HK15.</p></div>
          <div className="steps-grid">
            <article className="step-card"><div><Mail/><i>01</i></div><h3>Get in the circle</h3><p>Leave a wish and join our little Christmas tradition.</p></article>
            <article className="step-card"><div><Gift/><i>02</i></div><h3>A little mystery</h3><p>Find your match and keep the surprise a secret.</p></article>
            <article className="step-card"><div><Heart/><i>03</i></div><h3>One more memory</h3><p>Good friends, little gifts, and a night to remember.</p></article>
          </div>
        </section>}

        {view === "login" && <section className="screen narrow center-screen">
          <div className="seal"><Gift/></div><div className="eyebrow">YOUR HK15 CHRISTMAS ACCOUNT</div><h1>Before you join the circle...</h1>
          <p className="lead">Sign in with your personal Google account first. Once you're signed in, you can leave your wishlist and a little note for your Secret Santa.</p>
          {!supabaseConfigured && <p className="setup-message">Preview mode: Home and the responsive screens are available. To enable real Google sign-in and registration, configure Supabase in <code>.env.local</code>.</p>}
          {error && <p className="error-message">{error}</p>}
          <button className="primary-button full-button" onClick={signIn}>Continue with Google <ArrowRight size={16}/></button>
          <button className="text-button" onClick={() => navigate("home")}><ChevronLeft size={15}/> Back to Home</button>
        </section>}

        {view === "register" && <section className="screen narrow">
          <div className="center-screen"><div className="seal"><Mail/></div><div className="eyebrow">A LITTLE NOTE FROM YOU</div><h1>Let's make someone's Christmas a little brighter.</h1><p className="lead">A little wish, a little hello, or a tiny hint to help your Secret Santa make you smile.</p></div>
          {user && <p className="signed-in-note">Signed in as {user.email}</p>}
          <form onSubmit={submitRegistration}>
            <div className="form-field"><label>What should we call you? <span>Required</span></label><input required maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="Your name or nickname..."/></div>
            <div className="form-field"><label>A few things on your wishlist <span>Optional</span></label><small>Up to 5 little wishes. Dream a little!</small><textarea value={wishlist} onChange={e => setWishlist(e.target.value)} maxLength={500} placeholder={"A little bag of good coffee\nSomething cozy for a winter night"}/></div>
            <div className="form-field"><label>A little note to my Secret Santa <span>Optional</span></label><small>A favorite color, a tiny hint, or just a hello!</small><textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="Hey Santa! Here's a little something about me..."/><div className="char-count">{note.length} / 1,000 characters</div></div>
            {error && <p className="error-message">{error}</p>}
            <button className="primary-button full-button" disabled={busy}>{busy ? "Saving your little note..." : "Count me in!"} <ArrowRight size={16}/></button>
          </form>
          <p className="form-footnote">One little note, one little surprise, one more HK15 memory.</p>
        </section>}

        {view === "success" && <section className="screen narrow center-screen">
          <div className="seal"><Sparkles/></div><div className="eyebrow">A LITTLE CHRISTMAS PROMISE</div><h1>You're on the list!</h1>
          <p className="lead">Your little note has found its way to us. The magic will begin when the circle is ready.</p>
          <div className="success-box"><b>{progress.registered} of {progress.target} friends · One little circle</b><div className="progress-track"><span style={{width: `${Math.min(100, progress.registered / Math.max(1, progress.target) * 100)}%`}} /></div><p>{matchingUnlocked ? "The circle is ready. Your Christmas space is now open!" : "When all 11 friends have joined, or registration closes on December 12, your Christmas space will open."}</p></div>
          {matchingUnlocked ? <button className="primary-button full-button" onClick={() => navigate("space")}>Continue to Merry Christmas <ArrowRight size={16}/></button> : <p className="small-note">{progressLoading ? "Checking the circle..." : "Your My Space will open when the circle is ready."}</p>}
        </section>}

        {view === "space" && matchingUnlocked && <section className="screen narrow center-screen">
          <div className="seal"><Gift/></div><div className="eyebrow">YOUR HK15 CHRISTMAS SPACE</div><h1>Merry Christmas, {savedProfile?.display_name || "friend"}!</h1><p className="lead">A little Christmas secret, just for you.</p>
          <div className="success-box match-box"><Gift size={42}/><h2>{eventMatched && gift?.recipientName ? "Your little surprise is ready!" : "Your match is wrapped and waiting."}</h2><p>{eventMatched && gift?.recipientName ? "Your assignment is ready. Keep it a secret until Christmas night!" : "The circle is not complete yet. Your surprise will appear once matching begins."}</p>{eventMatched && gift?.recipientName && <><div className="recipient-name">{gift.recipientName}</div><p className="wishlist-label">Their wishlist</p>{gift.wishlist?.length ? <ul className="wish-list">{gift.wishlist.map((w: string, i: number) => <li key={i}>{w}</li>)}</ul> : <p>No wishlist shared.</p>}</>}
          </div>
          <p className="budget-line"><Gift size={15}/> Gift budget: <b>100,000 VND</b></p>
          {eventMatched && gift && <div className="space-actions"><button className="primary-button" onClick={() => openChat("baby")}>My Great Baby</button><button className="primary-button secondary-button" onClick={() => openChat("santa")}>My Secret Santa</button></div>}
          {!eventMatched && <p className="small-note">Come back when the circle is ready. Your private space will show your assignment here.</p>}
        </section>}

        {(view === "baby" || view === "santa") && <section className="screen narrow chat-screen">
          <div className="center-screen"><div className="seal"><Mail/></div><div className="eyebrow">THE ANONYMOUS POSTBOX</div><h1>{view === "baby" ? "My Great Baby" : "My Secret Santa"}</h1><p className="lead">{view === "baby" ? "A little note to the person you're gifting to." : "A little note from the person who's gifting to you."}</p></div>
          <div className="chat-deadline"><Clock3 size={16}/> Chat closes at the end of December 19, 2026 (Đà Lạt time).</div>
          <div className="chat-panel"><div className="chat-messages">{messages.length ? messages.map((m, i) => <div key={m.id || i} className={`message-bubble ${m.mine ? "mine" : ""}`}>{m.content}</div>) : <div className="empty-chat"><Mail size={30}/><h3>No letters yet</h3><p>Break the ice with a little hello or a friendly gift question.</p></div>}</div>
            {chatClosed ? <div className="chat-closed"><Lock size={15}/> This chat is now read-only. Your message history is still here.</div> : <form className="message-composer" onSubmit={sendMessage}><input value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} placeholder="Write a little note..." aria-label="Write an anonymous message"/><button disabled={!draft.trim()} aria-label="Send message"><Send size={18}/></button></form>}
          </div>
          {error && <p className="error-message">{error}</p>}
          <p className="privacy-note"><Lock size={14}/> Messages are anonymous. Please avoid sharing personal details.</p>
          <button className="text-button centered-button" onClick={() => navigate("space")}><ChevronLeft size={15}/> Back to My Space</button>
        </section>}
      </main>
      <footer className="site-footer">♡ &nbsp; Made for a little Christmas night in Đà Lạt. &nbsp; · &nbsp; HK15, always.</footer>
    </div>
  );
}
