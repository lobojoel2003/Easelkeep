import { describe, expect, it } from 'vitest';
import { guessFromFileName } from './photo';

describe('guessFromFileName', () => {
  it('reads a fully described painting', () => {
    const g = guessFromFileName('Blue Heron - oil on canvas - 24x36in - 2024.jpg');
    expect(g).toMatchObject({
      title: 'Blue Heron',
      medium: 'Oil on canvas',
      category: 'painting',
      height: 24,
      width: 36,
      unit: 'in',
      year: 2024,
    });
  });

  it('reads prints with edition numbers', () => {
    const g = guessFromFileName('harbor_linocut_3-25.png');
    expect(g).toMatchObject({
      title: 'Harbor',
      medium: 'Linocut',
      category: 'print',
      editionNo: 3,
      editionSize: 25,
    });
    expect(guessFromFileName('Tide Pools screenprint ed 50.jpg')).toMatchObject({
      title: 'Tide Pools',
      category: 'print',
      editionSize: 50,
    });
  });

  it('reads ceramics, photographs, centimetres and prices', () => {
    expect(guessFromFileName('moon jar porcelain 30x28x28cm $850.jpg')).toMatchObject({
      title: 'Moon Jar',
      medium: 'Porcelain',
      category: 'ceramic',
      height: 30,
      width: 28,
      depth: 28,
      unit: 'cm',
      price: 850,
    });
    expect(guessFromFileName('Fog Line (archival pigment print) 2023.tif')).toMatchObject({
      title: 'Fog Line',
      category: 'photograph',
      medium: 'Archival pigment print',
      year: 2023,
    });
    expect(guessFromFileName('study 400x300mm.jpg')).toMatchObject({
      height: 40,
      width: 30,
      unit: 'cm',
    });
  });

  it('falls back to Untitled for camera file names and uses the photo date', () => {
    expect(guessFromFileName('IMG_2041.HEIC', '2025-06-02T10:00:00')).toMatchObject({
      title: 'Untitled',
      year: 2025,
    });
    expect(guessFromFileName('DSC00012.jpg').title).toBe('Untitled');
  });

  it('title-cases lower-case names but keeps intentional casing', () => {
    expect(guessFromFileName('the long field.jpg').title).toBe('The Long Field');
    expect(guessFromFileName('McKenzie River in May.jpg').title).toBe('McKenzie River in May');
  });
});
