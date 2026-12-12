import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { apagarCadastro, lerUsuario, salvarCadastro, type DadosCadastro, type Usuario } from '@/services/usuario';

type Estado = {
  usuario: Usuario | null;
  carregado: boolean;
  salvar: (dados: DadosCadastro) => Promise<Usuario>;
  apagar: () => Promise<void>;
};

const UsuarioContext = createContext<Estado | null>(null);

export function UsuarioProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    lerUsuario()
      .then((u) => setUsuario(u))
      .finally(() => setCarregado(true));
  }, []);

  const salvar = useCallback(
    async (dados: DadosCadastro) => {
      const u = await salvarCadastro(dados, usuario);
      setUsuario(u);
      return u;
    },
    [usuario],
  );

  const apagar = useCallback(async () => {
    await apagarCadastro(usuario);
    setUsuario(null);
  }, [usuario]);

  const valor = useMemo(() => ({ usuario, carregado, salvar, apagar }), [usuario, carregado, salvar, apagar]);
  return <UsuarioContext.Provider value={valor}>{children}</UsuarioContext.Provider>;
}

export function useUsuario(): Estado {
  const ctx = useContext(UsuarioContext);
  if (!ctx) throw new Error('useUsuario precisa estar dentro de <UsuarioProvider>');
  return ctx;
}
