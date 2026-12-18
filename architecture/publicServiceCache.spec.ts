import {describe, it, expect} from 'vitest';
import {findCachedPublicServices, publicContainerFiles} from './publicServiceCache';

// A2 — docs/fix/cache/a2-uncache-guard-reads.md
describe('findCachedPublicServices', () => {
    it('flags a Public Service container that wraps a cached reader', () => {
        expect(findCachedPublicServices('x/di/fooPublic.container.ts', 'new FooReadOrchestrator(new CachedFooReader(repo))'))
            .toEqual(['x/di/fooPublic.container.ts: wraps CachedFooReader']);
    });

    it('accepts a container that passes the repository directly', () => {
        expect(findCachedPublicServices('x/di/fooPublic.container.ts', 'new FooReadOrchestrator(repo)')).toEqual([]);
    });
});

describe('Public Services', () => {
    it('Rule C: no Public Service wraps a cache', () => {
        const files = publicContainerFiles();
        expect(files.length).toBeGreaterThan(0);
        expect(files.flatMap(({file, content}) => findCachedPublicServices(file, content))).toEqual([]);
    });
});
