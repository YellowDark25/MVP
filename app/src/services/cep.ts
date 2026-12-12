/** ViaCEP não devolve coordenada. A BrasilAPI, no mesmo CEP, devolve o ponto para o pin. */
const URL_VIACEP = 'https://viacep.com.br/ws';
const URL_COORDENADA = 'https://brasilapi.com.br/api/cep/v2';

export type EnderecoCep = {
  cep: string;
  endereco: string;
  bairro: string;
  cidade: string;
  uf: string;
  lat: number | null;
  lon: number | null;
};

export function formatarCep(texto: string): string {
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length <= 5) return digitos;
  return `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
}

export function cepCompleto(texto: string): boolean {
  return texto.replace(/\D/g, '').length === 8;
}

export async function buscarPorCep(cep: string): Promise<EnderecoCep> {
  const digitos = cep.replace(/\D/g, '');
  const via = await fetch(`${URL_VIACEP}/${digitos}/json/`);
  if (!via.ok) throw new Error('Não foi possível consultar o CEP.');
  const json = (await via.json()) as ViaCep;
  if (json.erro || !json.localidade) throw new Error('CEP não encontrado.');
  const ponto = await coordenadasDoCep(digitos);
  return {
    cep: json.cep ?? formatarCep(digitos),
    endereco: json.logradouro ?? '',
    bairro: json.bairro ?? '',
    cidade: json.localidade,
    uf: json.uf ?? '',
    lat: ponto?.lat ?? null,
    lon: ponto?.lon ?? null,
  };
}

type ViaCep = {
  erro?: boolean;
  cep?: string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
};

async function coordenadasDoCep(digitos: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const resp = await fetch(`${URL_COORDENADA}/${digitos}`);
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      location?: { coordinates?: { latitude?: string; longitude?: string } };
    };
    const lat = Number(json.location?.coordinates?.latitude);
    const lon = Number(json.location?.coordinates?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon };
  } catch (causa) {
    console.warn('Coordenada do CEP indisponível', causa);
    return null;
  }
}
