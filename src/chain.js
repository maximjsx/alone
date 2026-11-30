import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_LENGTH = 200;
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|gg|xyz|de|ru|me|co|tv|ly|link|app|dev|sh|to)\b(?:\/\S*)?/gi;

// The chain of notes, each visitor leaves one for whoever comes next.
export class Chain {
    #directory;
    #blocked;
    #visitors = 0;
    #last = null;
    #saving = null;

    constructor(directory, blocked) {
        this.#directory = directory;
        this.#blocked = blocked;
    }

    static async open(directory) {
        await mkdir(directory, { recursive: true });
        const blocked = await readLines(join(directory, 'blocklist.txt'));
        const chain = new Chain(directory, blocked);
        const state = await readFile(join(directory, 'state.json'), 'utf8').catch(() => null);
        if (state) {
            const parsed = JSON.parse(state);
            chain.#visitors = parsed.visitors ?? 0;
            chain.#last = parsed.last ?? null;
        }
        return chain;
    }

    get visitors() {
        return this.#visitors;
    }

    get last() {
        return this.#last;
    }

    nextVisitor() {
        this.#visitors++;
        this.#persist();
        return this.#visitors;
    }

    // Returns the stored text, or null when nothing usable is left after cleaning.
    leave(text, visitor) {
        const clean = this.clean(text);
        if (!clean) {
            return null;
        }
        this.#last = { text: clean, visitor, at: Date.now() };
        this.#persist();
        appendFile(join(this.#directory, 'notes.ndjson'), JSON.stringify(this.#last) + '\n')
            .catch(error => console.error('Could not append note', error));
        return clean;
    }

    clean(text) {
        if (typeof text !== 'string') {
            return null;
        }
        const clean = text
            .replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, MAX_LENGTH)
            .replace(LINK, '[link]');
        if (!clean) {
            return null;
        }
        const lower = clean.toLowerCase();
        return this.#blocked.some(word => lower.includes(word)) ? null : clean;
    }

    #persist() {
        if (this.#saving) {
            return;
        }
        this.#saving = setTimeout(() => {
            this.#saving = null;
            const state = JSON.stringify({ visitors: this.#visitors, last: this.#last });
            writeFile(join(this.#directory, 'state.json'), state)
                .catch(error => console.error('Could not save state', error));
        }, 1000);
    }
}

async function readLines(path) {
    const content = await readFile(path, 'utf8').catch(() => '');
    return content
        .split('\n')
        .map(line => line.trim().toLowerCase())
        .filter(line => line && !line.startsWith('#'));
}
