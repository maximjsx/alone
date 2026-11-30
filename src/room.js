// One person inside, everybody else in line. Whoever reaches the front has a short window to claim the turn.
export class Room {
    #chain;
    #turnMs;
    #claimMs;
    #line = [];
    #current = null;
    #timer = null;
    #averageTurnMs;
    #dirty = true;

    constructor(chain, { turnMs, claimMs }) {
        this.#chain = chain;
        this.#turnMs = turnMs;
        this.#claimMs = claimMs;
        this.#averageTurnMs = turnMs * 0.8;
        setInterval(() => this.#broadcast(), 1000).unref();
    }

    get waiting() {
        return this.#line.length;
    }

    join(visitor) {
        visitor.state = 'waiting';
        this.#line.push(visitor);
        this.#dirty = true;
        this.#advance();
        if (visitor.state === 'waiting') {
            visitor.send({ t: 'queue', ...this.#status(this.#line.length - 1) });
        }
    }

    leave(visitor) {
        if (visitor === this.#current) {
            this.#end(visitor, false);
            return;
        }
        const index = this.#line.indexOf(visitor);
        if (index !== -1) {
            this.#line.splice(index, 1);
            this.#dirty = true;
        }
    }

    claim(visitor) {
        if (visitor !== this.#current || visitor.state !== 'claiming') {
            return;
        }
        clearTimeout(this.#timer);
        visitor.state = 'inside';
        visitor.number = this.#chain.nextVisitor();
        visitor.until = Date.now() + this.#turnMs;
        visitor.send({
            t: 'inside',
            number: visitor.number,
            seconds: this.#turnMs / 1000,
            note: this.#chain.last,
        });
        this.#timer = setTimeout(() => this.#end(visitor, true), this.#turnMs);
        this.#dirty = true;
    }

    write(visitor, text) {
        if (visitor !== this.#current || visitor.state !== 'inside' || visitor.wrote) {
            return;
        }
        const saved = this.#chain.leave(text, visitor.number);
        if (!saved) {
            visitor.send({ t: 'rejected' });
            return;
        }
        visitor.wrote = true;
        visitor.send({ t: 'saved', text: saved });
    }

    #advance() {
        if (this.#current) {
            return;
        }
        const next = this.#line.shift();
        if (!next) {
            return;
        }
        this.#current = next;
        next.state = 'claiming';
        next.since = Date.now();
        next.send({ t: 'ready', seconds: this.#claimMs / 1000 });
        this.#timer = setTimeout(() => {
            next.send({ t: 'missed' });
            next.close();
            this.#end(next, false);
        }, this.#claimMs);
        this.#dirty = true;
    }

    #end(visitor, timeUp) {
        if (visitor !== this.#current) {
            return;
        }
        clearTimeout(this.#timer);
        this.#current = null;
        const occupied = Date.now() - visitor.since;
        this.#averageTurnMs = this.#averageTurnMs * 0.9 + occupied * 0.1;
        if (timeUp) {
            visitor.send({ t: 'over', next: this.#chain.visitors + 1, wrote: Boolean(visitor.wrote) });
            visitor.close();
        }
        visitor.state = 'gone';
        this.#dirty = true;
        this.#advance();
    }

    #status(index) {
        const current = this.#current;
        const insideLeft = current?.state === 'inside' ? Math.max(0, current.until - Date.now()) : null;
        const ahead = index + (current ? 1 : 0);
        return {
            position: index + 1,
            waiting: this.#line.length,
            visitors: this.#chain.visitors,
            insideLeft,
            eta: Math.round(ahead * this.#averageTurnMs),
        };
    }

    #broadcast() {
        if (!this.#dirty) {
            return;
        }
        this.#dirty = false;
        this.#line.forEach((visitor, index) => visitor.send({ t: 'queue', ...this.#status(index) }));
    }
}
