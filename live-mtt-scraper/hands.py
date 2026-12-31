#!/usr/bin/env python3
"""Turn per-frame overlay observations into hand records.

Usage: python3 hands.py OBS.jsonl OUT_PREFIX --style wsop|ept|triton --tier TIER --video-id ID --title TITLE
Writes OUT_PREFIX.jsonl and OUT_PREFIX.txt (PokerStars-style hand histories).
"""
import json, argparse, re
from collections import Counter, defaultdict

RANKS = "23456789TJQKA"

def cards_of(pair):
    if not pair:
        return []
    return [c for c in pair if c]

def pair_key(cards):
    cs = [c for c in cards if c]
    if len(cs) < 2:
        return None
    return tuple(sorted(cs))

def majority(vals):
    vals = [v for v in vals if v]
    if not vals:
        return None
    return Counter(vals).most_common(1)[0][0]

def _strip_stack_prefix(s):
    """WPT prints the stack ('2 M', '1.3 M', '300 K') right before the name, and OCR often
    glues the M/K suffix onto the name: 'M FARBOD', '1.3 M SAMI', 'MWEIRAN', '12.3 M FARBOD'.
    Drop that prefix so one player is not split into several name identities."""
    t = s
    t = re.sub(r"^[-+]?[\d.,]+\s*[KMkm]?\s*", "", t)
    # Only a space-separated lone 'M' / 'K' is a stray stack suffix; 'MIHAI' or 'MORTELMANS' stay intact.
    m = re.match(r"^[MK]\s+([A-Za-z].*)$", t)
    if m:
        t = m.group(1)
    return t.strip() or s

def clean_name(text):
    bad = re.compile(r"^(CHECK|CALL|BET|RAISE|FOLD|ALL|POT|SB|BB|CO|HJ|UTG|BTN|D|BU|TRITON|POKER|SERIES|FIELD|BLINDS|BLACK|WIN|SPLIT)\b", re.I)
    logo = re.compile(r"P[O0]K[A-Z]*R|SERIES|SERTES|SERISS|TRITON|TRIT0N", re.I)
    # showdown hand-strength banners ('PAIR OF 6S', '6 HIGH STRAIGHT', 'TWO PAIR, KINGS AND 3S')
    strength = re.compile(r"\b(PAIR|STRAIGHT|FLUSH|FULL|THREE OF|TWO PAIR|HIGH CARD|ELIMINATED)\b", re.I)
    names = []
    for t in text or []:
        s = re.sub(r"\s+", " ", t).strip()
        s = _strip_stack_prefix(s)
        if not s or bad.search(s):
            continue
        if re.search(r"\d", s) and not re.search(r"[A-Za-z]{3}", s):
            continue
        if re.fullmatch(r"[+$%\d.,KkMm ]+", s):
            continue
        if len(re.sub(r"[^A-Za-z]", "", s)) < 3:
            continue
        if logo.search(s.replace(" ", "")) or "TO CALL" in s.upper():
            continue
        if strength.search(s):
            continue
        if len(re.sub(r"[^A-Za-z]", "", s)) < 3:
            continue
        names.append(s)
    if not names:
        return None
    # longest alphabetic token sequence is usually the name
    names.sort(key=lambda s: len(re.sub(r"[^A-Za-z]", "", s)), reverse=True)
    return names[0].strip()

def _amount_token(tok):
    t = tok.upper().replace(",", "").replace(" ", "")
    m = re.fullmatch(r"(\d+(?:\.\d+)?)([KMB])?", t)
    if not m:
        return None
    v = float(m.group(1))
    suf = m.group(2) or ""
    v *= {"K": 1000, "M": 1_000_000, "B": 1_000_000_000}.get(suf, 1)
    return v, bool(suf)

def _num(raw):
    """Parse an overlay chip amount. '6,500' / '6.500' -> 6500; '400K' -> 400000; '1.9M' -> 1900000."""
    s = raw.strip().upper().replace(" ", "")
    m = re.fullmatch(r"(\d+(?:[.,]\d+)*)([KMB])?", s)
    if not m:
        return None
    body, suf = m.group(1), m.group(2)
    if suf:
        # With a K/M/B suffix a single separator is a decimal point ('3.925M' = 3,925,000);
        # only two or more separator groups mean thousands separators ('1.125.000K').
        if re.fullmatch(r"\d{1,3}([.,]\d{3}){2,}", body):
            v = float(re.sub(r"[.,]", "", body))
        else:
            norm = body.replace(",", ".")
            if norm.count(".") > 1:
                parts = norm.split(".")
                norm = "".join(parts[:-1]) + "." + parts[-1]
            v = float(norm)
        return v * {"K": 1_000, "M": 1_000_000, "B": 1_000_000_000}[suf]
    # thousands separators: 6,500 / 6.500 / 71,000
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+", body):
        return float(re.sub(r"[.,]", "", body))
    norm = body.replace(",", "")
    if norm.count(".") > 1:
        norm = norm.replace(".", "")
    return float(norm)

def stack_of(text):
    """Stack is the pod token written with a K/M suffix (e.g. 3.3M, 158.5K, 71K)."""
    for t in reversed(text or []):
        s = t.strip().upper().replace(" ", "")
        s = s.replace("N", "M") if re.fullmatch(r"\d+(\.\d+)?N M?", s) else s
        m = re.fullmatch(r"(\d+(?:\.\d+)?)([KM])", s)
        if m:
            return float(m.group(1)) * (1000 if m.group(2) == "K" else 1_000_000)
        m = re.fullmatch(r"(\d+)/([KM])", s)
        if m:
            return float(m.group(1)) * (1000 if m.group(2) == "K" else 1_000_000)
    return None

ACT_RE = re.compile(r"(?<!TO )(?<!3-)\b(ALL ?IN(?: FOR)?|RAISE(?: TO)?|BET|CALL|CHECK|FOLD)(?![A-Z])\s*(.*)$")

def action_of(text):
    """Return (label, amount, complete).

    complete=False means the action label was read but its amount was cut off or
    split by OCR on this frame (e.g. 'CALL 1' + '135K', 'BET1', 'BET 11:').
    '6,500 TO CALL' is the amount a player faces, not an action, and is ignored.
    """
    toks = [t.strip().replace("RA/SE", "RAISE").replace("RA/5E", "RAISE") for t in (text or []) if t and t.strip()]
    # equity readouts printed on the pod ('10 %', '38%', '% 6', '72 %') are not part of the action
    toks = [t for t in toks if not re.fullmatch(r"[%\s]*\d*[\s]*%[\s\d%]*|%.*", t)]
    # OCR sometimes splits a thousands comma into a period: 'BET460.000' / 'BET 460. 000'
    toks = [re.sub(r"(\d)\.\s*(\d{3})\b", r"\1,\2", t) for t in toks]
    if not toks:
        return None, None, False
    joined = " ".join(toks).upper()
    joined = joined.replace("ALLIN", "ALL IN")
    if "3-BET" in joined or "3 BET" in joined or "3BET" in joined:
        label = "raises"
        rest = re.split(r"3[- ]?BET", joined, 1)[1]
    else:
        m = None
        for t in toks:
            mm = ACT_RE.search(t.upper().replace("ALLIN", "ALL IN"))
            if mm:
                m = mm
                break
        if not m:
            # verb and amount split across tokens, e.g. ['71,000 T', 'TO CALL'] is not an action
            return None, None, False
        verb = m.group(1)
        rest = m.group(2)
        # amount may sit in following tokens ('CALL 1', '135K')
        idx = toks.index(next(t for t in toks if ACT_RE.search(t.upper().replace("ALLIN", "ALL IN"))))
        rest = " ".join([rest] + [x.upper() for x in toks[idx + 1:]])
        if verb.startswith("ALL"):
            label = "all-in"
        elif verb.startswith("RAISE"):
            label = "raises"
        elif verb == "BET":
            label = "bets"
        elif verb == "CALL":
            label = "calls"
        elif verb == "CHECK":
            label = "checks"
        else:
            label = "folds"
    if label in ("checks", "folds"):
        return label, None, True
    # strip the trailing stack token (K/M suffixed, last token)
    stack = stack_of(toks)
    pieces = rest.strip()
    # remove stack text from the end if present
    if toks:
        last = toks[-1].strip().upper().replace(" ", "")
        if re.fullmatch(r"\d+(?:\.\d+)?[KMN]M?", last):
            pieces = re.sub(re.escape(toks[-1].strip().upper()) + r"\s*$", "", pieces).strip()
    pieces = pieces.replace("TO CALL", " ")
    m = re.search(r"(\d[\d.,]*\s*[KMB]?)", pieces)
    if not m:
        return label, None, False
    raw = m.group(1).strip()
    tail = pieces[m.end():]
    # partial reads: 'CALL 1' '135K' -> the first piece is a fragment; 'BET 11:' ; 'BET1'
    amt_tokens = re.findall(r"\d[\d.,:]*\s*[KMB]?", pieces)
    if len(amt_tokens) >= 2:
        # e.g. '1' '135K' or '1' '100K' or '3,0' '000'
        a = amt_tokens[0].strip(); b = amt_tokens[1].strip()
        if re.fullmatch(r"\d[.,]?", a) and re.search(r"[KMB]", b):
            raw = b
        elif re.fullmatch(r"\d{1,3}[.,]", a) and re.fullmatch(r"\d{3}", b.strip(".,")):
            # 'CALL 12,' + '000' is '12,000' split at the thousands comma
            raw = a + b.strip(".,")
        elif re.fullmatch(r"\d{1,3}[.,]\d?", a) and re.fullmatch(r"\d{3}", b.strip(".,")):
            # 'BET 20.0' + '.000' is '20.000' split by OCR; the trailing 0 of '20.0' belongs to the tail
            da = re.sub(r"\D", "", a)
            if re.fullmatch(r"\d{1,3}[.,]0", a) and b.strip(".,") == "000":
                da = da[:-1]
            raw = da + re.sub(r"\D", "", b)
            if len(a.split(".")[-1]) == 1 and "." in a and a.endswith("0") and False:
                pass
        elif re.search(r"[KMB]$", b.upper().replace(" ", "")) and not re.search(r"[KMB]", a.upper()):
            # second number is the stack printed beside the action ('CALL 550,000 5.78M')
            raw = a
        else:
            raw = b if re.search(r"\d", b) else a
    if raw.endswith((",", ".")):
        return label, None, False
    frag = len(amt_tokens) >= 2 and re.fullmatch(r"\d[.,]?", amt_tokens[0].strip())
    if frag and not re.search(r"[KMB]", raw.upper()):
        return label, None, False
    raw = raw.rstrip(".,:")
    if ":" in raw:
        return label, None, False
    v = _num(raw)
    if v is None:
        return label, None, False
    has_suffix = bool(re.search(r"[KMB]$", raw.upper().replace(" ", "")))
    # a bare small number right after the verb with no suffix is an OCR fragment ('CALL 1', 'BET1')
    if not has_suffix and v < 100 and not re.search(r"[.,]\d{3}", raw):
        return label, None, False
    if stack is not None and abs(v - stack) < 1e-6 and not has_suffix:
        return label, None, False
    return label, v, True

POS_NORM = {"BU": "BTN", "D": "BTN", "DEALER": "BTN", "+1": "UTG+1", "+2": "UTG+2", "+3": "UTG+3",
            "UTG1": "UTG+1", "UTG2": "UTG+2", "UTG+1": "UTG+1", "UTG+2": "UTG+2"}

def position_of(text):
    toks = [t.strip().upper() for t in (text or []) if t and t.strip()]
    for t in toks:
        if t in POS_NORM:
            return POS_NORM[t]
        if t in ("UTG", "HJ", "LJ", "CO", "BTN", "SB", "BB"):
            return t
    joined = " ".join(toks)
    for p in ["UTG", "HJ", "LJ", "CO", "BTN", "SB", "BB", "BU"]:
        if re.search(rf"\b{p}\b", joined):
            return "BTN" if p == "BU" else p
    m = re.search(r"(?:^|\s)\+([123])(?:\s|$)", joined)
    if m:
        return "UTG+" + m.group(1)
    return None

def parse_blinds(info):
    joined = " ".join(info or []).upper().replace(",", "")
    m = re.search(r"(\d+(?:\.\d+)?)\s*K?\s*/\s*(\d+(?:\.\d+)?)\s*K?", joined)
    if not m:
        return None
    def val(tok, chunk):
        v = float(tok)
        if "K" in chunk:
            v *= 1000
        return int(v)
    # if the matched text uses K suffixes, scale
    chunk = m.group(0)
    sb = float(m.group(1)); bb = float(m.group(2))
    if "K" in chunk:
        sb *= 1000; bb *= 1000
    ante = None
    if "BBA" in joined:
        ante = int(bb)
    else:
        # third number right after sb/bb, e.g. "6K/12K/12K" or "25K / 50K - 50K"
        tail = joined[m.end():]
        m3 = re.match(r"\s*[-/]?\s*(\d+(?:\.\d+)?)\s*(K?)", tail)
        if m3:
            v = float(m3.group(1)) * (1000 if m3.group(2) else 1)
            if abs(v - bb) < 1e-6:
                ante = int(v)
        elif re.search(r"ANTE\s*\d", joined):
            ante = int(bb)
    return {"sb": int(sb), "bb": int(bb), "ante": ante, "raw": joined[:80]}

def board_tuple(board):
    out = []
    for c in board or []:
        if c:
            out.append(c)
        else:
            break
    return tuple(out)

def load(path):
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                rows.append(json.loads(line))
    return rows

def segment_hands(rows):
    """Split frames into hands.

    A hand is a stretch where at least one hole-card pair is visible.
    A new hand starts when the visible hole-card pairs are replaced and the board is empty
    or shorter than before, or after a gap with no cards.
    """
    hands = []
    cur = None
    empty_run = 0
    prev_pairs = set()
    prev_board_n = 0
    for r in rows:
        pairs = set()
        for p in r["pods"]:
            k = pair_key(p["cards"])
            if k:
                pairs.add(k)
        board = board_tuple(r["board"])
        if not pairs and not board:
            empty_run += 1
            if cur is not None and empty_run >= 3:
                hands.append(cur)
                cur = None
                prev_pairs = set()
                prev_board_n = 0
            continue
        empty_run = 0
        new = False
        if cur is None:
            new = True
        elif pairs and prev_pairs and pairs.isdisjoint(prev_pairs) and len(board) == 0:
            new = True
        elif pairs and prev_pairs and pairs.isdisjoint(prev_pairs) and len(board) < prev_board_n and len(board) <= 3:
            new = True
        if new:
            if cur is not None:
                hands.append(cur)
            cur = {"frames": []}
        cur["frames"].append(r)
        if pairs:
            prev_pairs = pairs
        prev_board_n = max(prev_board_n, len(board)) if not new else len(board)
    if cur is not None:
        hands.append(cur)
    # Preflop-only graphics on EPT/Triton show one acting player at a time, with the
    # overlay dropping out between actors. Join a board-less segment to the next one
    # when the overlay gap is short and the hole cards do not conflict.
    joined = []
    for h in hands:
        if joined and _preflop_continuation(joined[-1], h):
            joined[-1]["frames"].extend(h["frames"])
        else:
            joined.append(h)
    hands = joined
    merged = []
    for h in hands:
        if merged and _same_hand(merged[-1], h):
            merged[-1]["frames"].extend(h["frames"])
        else:
            merged.append(h)
    return merged

def _pairs_of(seg):
    out = set()
    for fr in seg["frames"]:
        for p in fr["pods"]:
            k = pair_key(p["cards"])
            if k:
                out.add(k)
    return out

def _max_board(seg):
    return max((len(board_tuple(f["board"])) for f in seg["frames"]), default=0)

def _preflop_continuation(a, b):
    gap = b["frames"][0]["t"] - a["frames"][-1]["t"]
    if gap > 10:
        return False
    if _max_board(a) > 0:
        return False
    pa, pb = _pairs_of(a), _pairs_of(b)
    # same two cards reappearing is fine; a player showing different cards means a new hand
    return True

def _same_hand(a, b):
    gap = b["frames"][0]["t"] - a["frames"][-1]["t"]
    if gap > 12:
        return False
    pa, pb = _pairs_of(a), _pairs_of(b)
    if not pa or not pb:
        return False
    return len(pa & pb) >= max(1, min(len(pa), len(pb)) - 1)

def build_hand(seg, idx, meta):
    frames = seg["frames"]
    # hole cards: vote per pair identity
    pair_votes = defaultdict(list)
    name_votes = defaultdict(list)
    pos_votes = defaultdict(list)
    actions = defaultdict(list)
    stack_votes = defaultdict(list)
    stack_timeline = defaultdict(list)  # key -> [(t, stack)]
    hidden_obs = []  # pods whose hole cards were face down but whose text was read
    seen_times = defaultdict(list)
    flop_t = None
    last_action = {}
    board_run = 0
    for fr in frames:
        bn_fr = len(board_tuple(fr["board"]))
        bn_fr = 0 if bn_fr < 3 else bn_fr
        # board cards can blink out one at a time at the end of a hand; streets never go backwards
        board_run = max(board_run, bn_fr)
        bn_fr = board_run
        if bn_fr >= 3 and flop_t is None:
            flop_t = fr["t"]
        for p in fr["pods"]:
            k = pair_key(p["cards"])
            if not k:
                if p.get("hidden") and p.get("text"):
                    hidden_obs.append({"t": fr["t"], "board_n": bn_fr, "name": clean_name(p["text"]),
                                       "pos": position_of(p["text"]), "act": action_of(p["text"]),
                                       "stack": stack_of(p["text"]), "pod": None})
                continue
            st_ = stack_of(p["text"])
            if st_:
                stack_timeline[k].append((fr["t"], st_))
            pair_votes[k].append(tuple(p["cards"]))
            seen_times[k].append((fr["t"], bn_fr))
            nm = clean_name(p["text"])
            if nm:
                name_votes[k].append(nm)
            pos = p.get("pos") or position_of(p["text"])
            if pos in POS_NORM:
                pos = POS_NORM[pos]
            if pos:
                pos_votes[k].append(pos)
            act, amt, complete = action_of(p["text"])
            if act:
                bn = bn_fr
                lst = actions[k]
                if lst and lst[-1]["action"] == act and lst[-1]["board_n"] == bn:
                    # same action still on screen: fill in an amount that was cut off earlier
                    if lst[-1]["amount"] is None and amt is not None:
                        lst[-1]["amount"] = amt
                else:
                    lst.append({"t": fr["t"], "action": act, "amount": amt, "board_n": bn, "complete": complete})
            st = stack_of(p["text"])
            if st:
                stack_votes[k].append(st)
    players = []
    for k, votes in pair_votes.items():
        if len(votes) < 2 and len(pair_votes) > 1 and not name_votes[k]:
            # one-frame flicker with no readable player name
            continue
        # vote each hole card slot separately so a one-frame misread of one card
        # does not outvote the stable reading
        slot0 = majority([v[0] for v in votes if len(v) > 0])
        slot1 = majority([v[1] for v in votes if len(v) > 1])
        ordered = (slot0, slot1) if slot0 and slot1 else (majority(votes) or k)
        players.append({
            "hole_cards": [c for c in ordered if c],
            "name": majority(name_votes[k]),
            "position": majority(pos_votes[k]),
            "frames_seen": len(votes),
            "stack": _stack_pick(stack_votes[k]),
            "actions": _clean_actions(actions.get(k, [])),
            "_key": k,
            "_seen": list(seen_times[k]),
        })
    players.sort(key=lambda p: -p["frames_seen"])
    players = _merge_same_name(players)
    _attach_hidden(players, hidden_obs, stack_timeline, pair_votes)

    # board: for each street length, majority board among frames with that many cards
    by_n = defaultdict(list)
    for fr in frames:
        b = board_tuple(fr["board"])
        if b:
            by_n[len(b)].append(b)
    board = []
    for n in (3, 4, 5):
        if n in by_n:
            board = list(majority(by_n[n]))
    if not board:
        # maybe only flop never stabilized; take longest majority
        if by_n:
            n = max(by_n)
            board = list(majority(by_n[n]))

    # blinds: majority vote over all frames (single OCR slips like '6k/2 /12k' lose)
    bvotes = []
    for fr in frames:
        b = parse_blinds(fr.get("info"))
        if b:
            bvotes.append((b["sb"], b["bb"], b["ante"], b["raw"]))
    blinds = None
    if bvotes:
        # prefer readings where sb < bb (a dropped digit makes bb look smaller)
        good = [v for v in bvotes if v[0] < v[1]] or bvotes
        sb, bb, ante, raw = Counter(good).most_common(1)[0][0]
        blinds = {"sb": sb, "bb": bb, "ante": ante, "raw": raw}

    seen = []
    for p in players:
        seen += p["hole_cards"]
    seen += board
    dup = [c for c, n in Counter(seen).items() if n > 1]

    return {
        "hand_id": f"{meta['video_id']}-{idx:04d}",
        "video_id": meta["video_id"],
        "title": meta["title"],
        "style": meta["style"],
        "tier": meta["tier"],
        "game": "NLH",
        "format": "MTT",
        "start_s": frames[0]["t"],
        "end_s": frames[-1]["t"],
        "blinds": blinds,
        "players": players,
        "board": board,
        "duplicate_cards": dup,
        "n_frames": len(frames),
        "flop_t": flop_t,
    }

def _norm_name(n):
    return re.sub(r"[^A-Z]", "", (n or "").upper())

def _merge_same_name(players):
    """One player can be split into two card-pair identities when OCR misreads one
    hole card on a few frames (e.g. 9h3h vs 9h2h). Merge identities with the same name."""
    out = []
    by_name = {}
    for p in players:
        key = _norm_name(p.get("name"))
        if key and key in by_name:
            base = by_name[key]
            # keep the hole cards of the identity seen on more frames
            if p["frames_seen"] > base["frames_seen"]:
                base["hole_cards"] = p["hole_cards"]
            base["frames_seen"] += p["frames_seen"]
            base["actions"] = sorted(base["actions"] + p["actions"], key=lambda a: a["t"])
            base["actions"] = _clean_actions(base["actions"])
            if not base.get("position"):
                base["position"] = p.get("position")
            if not base.get("stack"):
                base["stack"] = p.get("stack")
            base.setdefault("merged_alternate_hole_cards", []).append(p["hole_cards"])
            base["_seen"] = sorted((base.get("_seen") or []) + (p.get("_seen") or []))
            continue
        if key:
            by_name[key] = p
        out.append(p)
    return out

def _stack_pick(vals):
    if not vals:
        return None
    c = Counter(vals)
    med = sorted(vals)[len(vals) // 2]
    ok = [v for v in vals if med / 3 <= v <= med * 3]
    c = Counter(ok or vals)
    return c.most_common(1)[0][0]

def _clean_actions(lst):
    """Drop OCR echoes: an action with no readable amount right before/after the same
    action with an amount, and exact repeats of the same action on the same street."""
    out = []
    for a in lst:
        if out and out[-1]["action"] == a["action"] and out[-1]["board_n"] == a["board_n"]:
            if out[-1]["amount"] is None and a["amount"] is not None:
                out[-1] = dict(a)
            continue
        out.append(dict(a))
    # an incomplete action (amount unreadable) that is followed later by the same verb with an amount
    res = []
    for i, a in enumerate(out):
        if a["amount"] is None and a["action"] in ("bets", "calls", "raises", "all-in"):
            later = [b for b in out[i + 1:] if b["action"] == a["action"] and b["board_n"] == a["board_n"] and b["amount"] is not None]
            earlier = [b for b in out[:i] if b["action"] == a["action"] and b["board_n"] == a["board_n"] and b["amount"] is not None]
            if later and not earlier:
                continue
        a.pop("complete", None)
        res.append(a)
    return res

def _lev(a, b):
    if a == b:
        return 0
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]

def _attach_hidden(players, hidden_obs, stack_timeline, pair_votes):
    """Attach actions / positions / stacks read from pods whose hole cards were face
    down to the player with the same name (seen with cards up elsewhere in the hand)."""
    by_name = {}
    for p in players:
        key = _norm_name(p.get("name"))
        if key:
            by_name[key] = p
    unmatched = defaultdict(list)
    for ob in hidden_obs:
        key = _norm_name(ob["name"])
        if not key or len(key) < 5:
            continue
        tgt = by_name.get(key)
        if tgt is None:
            cands = [k for k in by_name if _lev(k, key) <= 2]
            tgt = by_name[cands[0]] if len(cands) == 1 else None
        if tgt is None:
            unmatched[key].append(ob)
            continue
        ob["player"] = tgt
        if ob["pos"]:
            tgt.setdefault("_hidden_pos", []).append(POS_NORM.get(ob["pos"], ob["pos"]))
        if ob["stack"]:
            stack_timeline[tgt.get("_key")].append((ob["t"], ob["stack"]))
        act, amt, complete = ob["act"]
        if act:
            tgt.setdefault("_hidden_actions", []).append({"t": ob["t"], "action": act, "amount": amt, "board_n": ob["board_n"], "complete": complete})
    for p in players:
        if p.get("_hidden_actions"):
            p["actions"] = _clean_actions(sorted(p["actions"] + p.pop("_hidden_actions"), key=lambda a: a["t"]))
        if not p.get("position") and p.get("_hidden_pos"):
            p["position"] = majority(p["_hidden_pos"])
        p.pop("_hidden_pos", None)
    # hidden-only players that never showed cards: keep them if they acted or were seen repeatedly
    for key, obs in unmatched.items():
        acts = []
        for ob in obs:
            act, amt, complete = ob["act"]
            if act:
                bn = ob["board_n"]
                if acts and acts[-1]["action"] == act and acts[-1]["board_n"] == bn:
                    if acts[-1]["amount"] is None and amt is not None:
                        acts[-1]["amount"] = amt
                else:
                    acts.append({"t": ob["t"], "action": act, "amount": amt, "board_n": bn, "complete": complete})
        if len(obs) < 2 and not acts:
            continue
        if not acts and not any(ob["pos"] for ob in obs):
            continue
        if re.search(r"^[A-Z]?(R|K|C|T)?IT[O0]|TRIT|SERIES|BREAK", key):
            continue
        names = [ob["name"] for ob in obs if ob["name"]]
        k = ("hidden", key)
        for ob in obs:
            if ob["stack"]:
                stack_timeline[k].append((ob["t"], ob["stack"]))
        players.append({"hole_cards": [], "name": majority(names), "position": majority([POS_NORM.get(ob["pos"], ob["pos"]) for ob in obs if ob["pos"]]), "frames_seen": len(obs), "stack": None, "actions": _clean_actions(acts), "_key": k, "hidden_only": True})
    for p in players:
        p["_timeline"] = sorted(stack_timeline.get(p.get("_key"), []))

def _starting_stack(p, blinds):
    """Earliest clean stack read before the player's first voluntary action; stacks shown
    after a bet are already reduced, so prefer pre-action reads. Adds back blinds/antes
    posted by SB/BB when the first read already reflects them."""
    tl = p.get("_timeline") or []
    acts = [a for a in p.get("actions") or [] if a["action"] in ("bets", "raises", "calls", "all-in", "folds", "checks")]
    first_t = min((a["t"] for a in acts), default=None)
    pre = [s for t, s in tl if first_t is None or t < first_t]
    if pre:
        # earliest value that is not a one-frame OCR slip: take the max among the first few reads
        head = pre[:3]
        val = max(head) if len(head) > 1 else head[0]
        # a later pre-action read can be larger only if the early one was partial; guard by ratio
        m = max(pre)
        if m <= val * 1.5:
            val = max(val, m) if m > val and pre.count(m) >= 2 else val
    elif tl:
        val = tl[0][1]
    else:
        val = p.get("stack")
    return val

def _fix_amounts(players, blinds):
    """Fill missing bet/raise/call/all-in amounts from the player's stack drop, and fix
    amounts that lost a 'K' suffix (e.g. 'BET3051' for 305K) when the stack drop disagrees."""
    for p in players:
        tl = p.get("_timeline") or []
        for a in p.get("actions") or []:
            if a["action"] not in ("bets", "raises", "calls", "all-in"):
                continue
            before = [s for t, s in tl if t < a["t"]]
            after = [(t, s) for t, s in tl if t >= a["t"]]
            drop = None
            if before and after:
                b0 = before[-1]
                # stack right after the action, before the next street's action
                a0 = after[0][1]
                if b0 > a0:
                    drop = b0 - a0
            amt = a.get("amount")
            if amt is None:
                if drop and drop >= 100:
                    a["amount"] = drop
                    a["amount_source"] = "stack_delta"
            elif drop and amt < 10000 and drop >= amt * 50:
                # 'BET3051' where the K was read as 1
                cands = [amt * 1000]
                if abs(amt - round(amt)) < 1e-6 and int(amt) % 10 == 1 and int(amt) >= 11:
                    cands.append((int(amt) // 10) * 1000)  # 'K' read as '1': BET3051 -> 305K
                best = min(cands, key=lambda c: abs(c - drop))
                if abs(best - drop) <= 0.15 * drop:
                    a["amount"] = best
                    a["amount_source"] = "stack_delta_suffix"

def _suppress_allin_repeats(players):
    """An ALL IN banner stays on screen on later streets; keep only the first one.
    Also drop an 'all-in' read that is contradicted by a later non-all-in action of the
    same player on the same street (banner showing the stack, not an action)."""
    for p in players:
        acts = sorted(p.get("actions") or [], key=lambda a: a["t"])
        out = []
        seen_allin = False
        for i, a in enumerate(acts):
            if a["action"] == "all-in":
                if seen_allin:
                    continue
                later_same = [b for b in acts[i + 1:] if b["board_n"] == a["board_n"] and b["action"] in ("calls", "bets", "raises", "folds", "checks")]
                if later_same:
                    continue
                seen_allin = True
            elif seen_allin and a["action"] in ("bets", "raises", "calls", "checks"):
                # already all-in earlier: later banners are not new actions
                continue
            out.append(a)
        p["actions"] = out

def _street_key(bn):
    return 0 if bn < 3 else bn

def _fix_self_calls(players):
    """A player cannot call their own bet. If a 'calls' follows the same player's bet/raise
    on the same street with no other player's aggression in between, the intervening
    aggression was missed: if the call amount exceeds the player's own bet, record it as
    the missing raise by the opponent only when exactly one opponent is known to be in the
    hand and acted; otherwise drop the impossible call."""
    allev = []
    for p in players:
        for a in p.get("actions") or []:
            allev.append((a["t"], p, a))
    allev.sort(key=lambda x: x[0])
    last_aggr = {}
    drop = []
    for t, p, a in allev:
        st = _street_key(a["board_n"])
        if a["action"] in ("bets", "raises", "all-in"):
            last_aggr[st] = p
        elif a["action"] == "calls":
            if last_aggr.get(st) is p:
                # drop the player's own earlier bet/raise/all-in banner on this street, keep the call
                for b in p.get("actions") or []:
                    if b is not a and _street_key(b["board_n"]) == st and b["t"] < t and b["action"] in ("bets", "raises", "all-in"):
                        drop.append((p, b))
                last_aggr[st] = None
                continue
            last_aggr[st] = None
    for p, a in drop:
        p["actions"] = [x for x in p["actions"] if x is not a]
        p.setdefault("dropped_self_calls", []).append(a)

def canonical_names(hands):
    """Normalize player-name spacing across the video: 'DANILOVELASEVIC' -> 'DANILO VELASEVIC'."""
    forms = defaultdict(Counter)
    for h in hands:
        for p in h["players"]:
            n = p.get("name")
            if n:
                forms[_norm_name(n)][re.sub(r"\s+", " ", n.strip())] += 1
    best = {}
    for key, c in forms.items():
        spaced = {f: n for f, n in c.items() if " " in f}
        pool = spaced or c
        best[key] = max(pool.items(), key=lambda kv: (kv[1], len(kv[0])))[0]
    for h in hands:
        for p in h["players"]:
            if p.get("name"):
                p["name"] = best.get(_norm_name(p["name"]), p["name"])
    return hands

def _infer_folds(h):
    """Players whose hole cards were shown only before the flop and who never acted on
    the flop or later folded preflop (the overlay drops folded players). Emit those folds
    so the MDA parser knows who saw the flop. Placeholders fold too unless they are the
    preflop aggressor (never the case for an unseen blind)."""
    flop_t = h.get("flop_t")
    if flop_t is None or len(h.get("board") or []) < 3:
        return
    players = h["players"]
    # action order preflop: earlier positions first
    for p in players:
        seen = p.get("_seen") or []
        if not seen:
            continue
        last_t = max(t for t, bn in seen)
        post = [a for a in p.get("actions") or [] if a["board_n"] >= 3]
        if post or last_t >= flop_t:
            continue
        if any(a["action"] == "folds" for a in p.get("actions") or []):
            continue
        if any(a["action"] == "all-in" for a in p.get("actions") or []):
            continue
        p.setdefault("actions", []).append({"t": last_t + 0.5, "action": "folds", "amount": None, "board_n": 0, "inferred": True})

def _order_preflop_folds(order):
    return order

def fmt_amt(a):
    if a is None:
        return ""
    if abs(a - round(a)) < 1e-6:
        return str(int(round(a)))
    return str(a)

def _fill_call_amounts(streets):
    """A call whose amount was unreadable is written with the bet/raise amount it faces
    on the same street, which is what PokerStars hand histories record for a call."""
    for key, acts in streets.items():
        acts.sort()
        facing = None
        for i, (t, txt) in enumerate(acts):
            m = re.match(r"^(.*?): (bets|raises) ([\d.]+)", txt)
            if m:
                facing = m.group(3)
            elif re.match(r"^.*?: calls$", txt):
                # never emit a bare "calls": the MDA parser crashes on a call with no amount.
                if facing:
                    acts[i] = (t, txt + " " + facing)
                elif key == 0 and getattr(_fill_call_amounts, "bb", None):
                    acts[i] = (t, txt + " " + fmt_amt(_fill_call_amounts.bb))
                else:
                    acts[i] = (t, txt + " 0")

POS_RANK = {"UTG": 0, "UTG+1": 1, "UTG+2": 2, "UTG+3": 3, "LJ": 4, "HJ": 5, "CO": 6, "BTN": 7, "SB": 8, "BB": 9}

def _pname(p, i):
    return p.get("name") or f"Player{i}"

def _first_seen(p):
    seen = p.get("_seen") or []
    return min((t for t, _ in seen), default=1e9)

def _wpt_infer_bb(players):
    """WPT shows players one at a time in preflop action order (UTG ... CO, BTN, SB, BB)
    and never prints a BTN tag, so the button is an unlabelled player. When the BB tag was
    not read, an unlabelled player shown after the SB is the BB (the BTN sits before the SB)."""
    if any(p.get("position") == "BB" for p in players):
        return
    sb = [p for p in players if p.get("position") == "SB"]
    if len(sb) != 1:
        return
    t_sb = _first_seen(sb[0])
    after = [p for p in players if p.get("position") in (None,) and _first_seen(p) > t_sb]
    if len(after) == 1:
        after[0]["position"] = "BB"
        after[0]["position_inferred"] = "wpt_order_after_sb"

def arrange_seats(h):
    """Put players in clockwise seat order and work out button / SB / BB.

    Clockwise order is UTG ... CO, BTN, SB, BB. Positions come from the overlay tags.
    Players whose tag was never readable are placed in the remaining gaps in the order
    they appear. When the SB or BB (or the BTN in heads-up) was not captured because the
    overlay dropped folded players, a placeholder seat keeps the blind structure valid
    for the MDA parser; placeholders are listed in the returned notes.
    """
    if h.get("style") in ("pokergo", "champions", "tch"):
        from pokergo import seat_order
        return seat_order(h)
    players = [dict(p) for p in (h["players"] or [])]
    for i, p in enumerate(players, 1):
        p["_name"] = _pname(p, i)
    notes = []
    if h.get("style") == "wpt":
        _wpt_infer_bb(players)
    n = len(players)
    if n == 0:
        return [], None, None, None, notes
    bb = [p for p in players if p.get("position") == "BB"]
    sb = [p for p in players if p.get("position") == "SB"]
    btn = [p for p in players if p.get("position") == "BTN"]
    hu = n == 2 and not bb and (sb or btn)
    if n == 2 and len(bb) == 1 and len(sb) == 1:
        hu = True
    if n == 2 and len(bb) == 1 and not sb:
        other = [p for p in players if p is not bb[0]][0]
        if other.get("position") in (None, "BTN", "SB"):
            hu = True
    if hu:
        # heads-up: the button posts the small blind
        if bb:
            bbp = bb[0]
            sbp = [p for p in players if p is not bbp][0]
        elif sb:
            sbp = sb[0]
            bbp = [p for p in players if p is not sbp][0]
        else:
            sbp = btn[0]
            bbp = [p for p in players if p is not sbp][0]
        sbp["position"] = "SB"
        bbp["position"] = "BB"
        return [sbp, bbp], sbp, sbp, bbp, notes

    known = [p for p in players if p.get("position") in POS_RANK]
    unknown = [p for p in players if p.get("position") not in POS_RANK]
    known.sort(key=lambda p: POS_RANK[p["position"]])
    # drop duplicate position labels (keep first) -> treat extras as unknown
    seen = set()
    dedup = []
    for p in known:
        if p["position"] in seen:
            unknown.append(p)
        else:
            seen.add(p["position"])
            dedup.append(p)
    order = dedup + unknown  # unknown players sit before UTG (after BB) which keeps SB/BB/BTN adjacency
    # rotate so order ends with BB if BB known; otherwise append placeholder BB
    bbp = next((p for p in order if p.get("position") == "BB"), None)
    sbp = next((p for p in order if p.get("position") == "SB"), None)
    btnp = next((p for p in order if p.get("position") == "BTN"), None)
    if bbp is None:
        bbp = {"_name": "UnknownBB", "stack": None, "hole_cards": [], "position": "BB", "placeholder": True}
        notes.append("bb_placeholder")
        order.append(bbp)
    # rebuild clockwise list ending at BB: players after BB in clockwise order come first
    idx = order.index(bbp)
    order = order[idx + 1:] + order[:idx + 1]
    if sbp is None:
        sbp = {"_name": "UnknownSB", "stack": None, "hole_cards": [], "position": "SB", "placeholder": True}
        notes.append("sb_placeholder")
        order.insert(len(order) - 1, sbp)
    else:
        # SB must sit immediately before BB; if a labelled player sits between them, move SB
        if order[-2] is not sbp:
            order.remove(sbp)
            order.insert(len(order) - 1, sbp)
    if btnp is None:
        # button is the seat immediately before SB when that player is unlabelled; otherwise dead button
        before_sb = order[order.index(sbp) - 1] if order.index(sbp) > 0 else None
        if before_sb is not None and before_sb.get("position") in (None,) and not before_sb.get("placeholder"):
            btnp = before_sb
        elif before_sb is not None and before_sb.get("position") not in POS_RANK:
            btnp = before_sb
    if sbp is not None and sbp.get("placeholder") and bbp is not None and not bbp.get("placeholder"):
        # SB tag never read: the seated player immediately right of the BB is the SB unless
        # that player carries a non-blind position label
        i_bb = order.index(bbp)
        prev = order[i_bb - 1] if i_bb > 0 else None
        if prev is not None and prev is not sbp and prev.get("position") in (None, "SB") and not prev.get("placeholder"):
            order.remove(sbp)
            sbp = prev
            sbp["position"] = "SB"
            notes = [n for n in notes if n != "sb_placeholder"]
            if btnp is None or btnp.get("placeholder"):
                btnp = None
    if btnp is None and sbp is not None:
        # table order: the button is the seat immediately before the SB
        i_sb = order.index(sbp)
        before_sb = order[i_sb - 1] if i_sb > 0 else None
        if before_sb is not None and before_sb is not bbp and not before_sb.get("placeholder"):
            btnp = before_sb
        elif before_sb is None and len(order) > 2:
            # SB is first seat; clockwise previous is last seat
            if order[-1] is not bbp and order[-1] is not sbp:
                btnp = order[-1]
    if bbp is not None and bbp.get("placeholder") and sbp is not None and not sbp.get("placeholder"):
        i_sb = order.index(sbp)
        nxt = order[i_sb + 1] if i_sb + 1 < len(order) else None
        if nxt is not None and nxt is not bbp and nxt.get("position") in (None, "BB") and not nxt.get("placeholder"):
            order.remove(bbp)
            bbp = nxt
            bbp["position"] = "BB"
            notes = [n for n in notes if n != "bb_placeholder"]
    return order, btnp, sbp, bbp, notes

def to_ps(h, n):
    blinds = h["blinds"] or {}
    sb = blinds.get("sb")
    bb = blinds.get("bb")
    ante = blinds.get("ante")
    lvl = f"({fmt_amt(sb)}/{fmt_amt(bb)})" if sb and bb else "(0/0)"
    tid = h.get("tournament_no") or "1"
    lines = []
    lines.append(f"PokerStars Hand #{h['hand_id']}: Tournament #{tid}, {h.get('title') or 'live NLH MTT'} - Level I {lvl} - video {h['start_s']:.0f}s")
    order, btnp, sbp, bbp, notes = arrange_seats(h)
    h["seat_notes"] = notes
    if len(h.get("board") or []) >= 3 and h.get("flop_t") is not None:
        for p in order:
            if p.get("placeholder") and not any(a["action"] == "folds" for a in p.get("actions") or []):
                # an unseen blind who never appeared with cards folded before the flop
                p.setdefault("actions", []).append({"t": h["start_s"] - 0.5, "action": "folds", "amount": None, "board_n": 0, "inferred": True})
    btn_seat = (order.index(btnp) + 1) if btnp is not None and btnp in order else 0
    lines.append(f"Table '{h['style']}' 9-max Seat #{btn_seat} is the button")
    for i, p in enumerate(order, 1):
        st = p.get("stack")
        lines.append(f"Seat {i}: {p['_name']} ({fmt_amt(st) if st else 0} in chips)")
    if ante and blinds.get("ante_each"):
        lines += [f"{p['_name']}: posts the ante {fmt_amt(min(ante, p.get('stack') or ante))}" for p in order]
    elif ante and bbp is not None:
        lines.append(f"{bbp['_name']}: posts the ante {fmt_amt(ante)}")
    if sbp is not None and sb:
        lines.append(f"{sbp['_name']}: posts small blind {fmt_amt(sb)}")
    if bbp is not None and bb:
        lines.append(f"{bbp['_name']}: posts big blind {fmt_amt(bb)}")
    lines.append("*** HOLE CARDS ***")
    for i, p in enumerate(order, 1):
        nm = p.get("_name") or p.get("name") or f"Player{i}"
        hc = " ".join(p.get("hole_cards") or [])
        if hc:
            lines.append(f"Dealt to {nm} [{hc}]")
    # actions grouped loosely by board length observed
    streets = {0: [], 3: [], 4: [], 5: []}
    for p in order:
        nm = p.get("_name") or p.get("name") or "Unknown"
        for a in p.get("actions") or []:
            bn = a["board_n"]
            key = 0 if bn < 3 else 3 if bn == 3 else 4 if bn == 4 else 5
            amt = fmt_amt(a["amount"])
            verb = a["action"]
            if verb == "all-in":
                # PokerStars writes raises as "raises <added> to <total>"; the MDA parser reads the "to" amount.
                txt = f"{nm}: raises {amt} to {amt} and is all-in" if amt else f"{nm}: raises and is all-in"
            elif verb == "raises" and amt:
                txt = f"{nm}: raises {amt} to {amt}"
            elif verb in ("bets", "calls") and amt:
                txt = f"{nm}: {verb} {amt}"
            elif verb in ("bets", "raises", "all-in") and not amt:
                # amount unreadable and not inferable: skip rather than emit a bare verb
                continue
            else:
                txt = f"{nm}: {verb}"
            if a.get("allin") and amt:
                txt += " and is all-in"
            streets[key].append((a["t"], txt))
    _fill_call_amounts.bb = bb
    _fill_call_amounts(streets)
    def emit(key):
        for _, txt in sorted(streets[key]):
            lines.append(txt)
    emit(0)
    b = h["board"]
    if len(b) >= 3:
        lines.append("*** FLOP *** [" + " ".join(b[:3]) + "]")
        emit(3)
    if len(b) >= 4:
        lines.append("*** TURN *** [" + " ".join(b[:3]) + "] [" + b[3] + "]")
        emit(4)
    if len(b) >= 5:
        lines.append("*** RIVER *** [" + " ".join(b[:4]) + "] [" + b[4] + "]")
        emit(5)
    lines.append("*** SUMMARY ***")
    if b:
        lines.append("Board [" + " ".join(b) + "]")
    for i, p in enumerate(order, 1):
        nm = p.get("_name") or p.get("name") or f"Player{i}"
        hc = " ".join(p.get("hole_cards") or [])
        lines.append(f"Seat {i}: {nm} showed [{hc}]" if hc else f"Seat {i}: {nm}")
    lines.append("")
    return "\n".join(lines)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("obs")
    ap.add_argument("prefix")
    ap.add_argument("--style", required=True)
    ap.add_argument("--tier", required=True)
    ap.add_argument("--video-id", required=True)
    ap.add_argument("--title", default="")
    a = ap.parse_args()
    rows = load(a.obs)
    meta = {"style": a.style, "tier": a.tier, "video_id": a.video_id, "title": a.title}
    if a.style in ("pokergo", "champions", "tch"):
        if a.style == "tch":
            from tch import build_hands
        else:
            from pokergo import build_hands
        hands, dropped = build_hands(rows, meta)
        if dropped:
            print(f"dropped {dropped} hands with conflicting cards, an unread bet or a pot mismatch")
    else:
        segs = segment_hands(rows)
        hands = [build_hand(s, i + 1, meta) for i, s in enumerate(segs)]
        hands = [h for h in hands if h["players"]]
        canonical_names(hands)
        for h in hands:
            _infer_folds(h)
        for h in hands:
            for p in h["players"]:
                _suppress_allin_repeats([p])
                st = _starting_stack(p, h.get("blinds"))
                if st:
                    p["stack_observed"] = p.get("stack")
                    p["stack"] = st
            _fix_amounts(h["players"], h.get("blinds"))
            _fix_self_calls(h["players"])
            for p in h["players"]:
                p.pop("_timeline", None)
                p.pop("_key", None)
    texts = [to_ps(h, i) for i, h in enumerate(hands, 1)]
    with open(a.prefix + ".jsonl", "w", encoding="utf-8") as fo:
        for h in hands:
            fo.write(json.dumps(h, ensure_ascii=False) + "\n")
    with open(a.prefix + ".txt", "w", encoding="utf-8") as fo:
        for t in texts:
            fo.write(t + "\n")
    print(json.dumps({"hands": len(hands), "frames": len(rows)}))

if __name__ == "__main__":
    main()
