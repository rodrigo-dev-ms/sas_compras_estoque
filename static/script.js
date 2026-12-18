/**
 * @fileoverview Lógica de manipulação do DOM, integração com API RESTful,
 * gestão de usuários (admin), filtros de histórico e exportação PDF.
 * @author Quicker Telecom Dev Team
 * @version 3.0.0
 */

'use strict';

// ═══════════════════════════════════════════════════════════════════════════
// CONSTANTES E ESTADO
// ═══════════════════════════════════════════════════════════════════════════

const API_BASE     = '/api/solicitacoes';
const API_USUARIOS = '/api/usuarios';

/** @type {number} Contador global para IDs únicos de linha de material */
let contador = 1;

/** @type {number|null} ID da O.S. atualmente em edição (null = Nova Solicitação) */
let solicitacaoAtualId = null;

/** @type {Array<object>} Cache local das solicitações carregadas */
let solicitacoesCache = [];

/** @type {string} Filtro de status ativo para o histórico */
let filtroStatusAtual = '';

// ═══════════════════════════════════════════════════════════════════════════
// SISTEMA DE ABAS E NAVEGAÇÃO
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Move o formulário e botões de ação para a aba desejada.
 */
function moverFormularioPara(destinoId) {
    const pdfArea = document.getElementById('pdf-area');
    const actionBar = document.querySelector('.action-bar');
    const destino = document.getElementById(destinoId);
    
    if (pdfArea && actionBar && destino) {
        destino.appendChild(pdfArea);
        destino.appendChild(actionBar);
    }
}

/**
 * Restaura a visão da aba de Histórico para exibir a listagem e filtros.
 */
function restaurarHistoricoParaListagem() {
    const wrapper = document.getElementById('historico-tabela-wrapper');
    const filters = document.querySelector('.historico-filters');
    const docHeader = document.querySelector('#tab-historico .doc-header');
    
    if (wrapper) wrapper.style.display = '';
    if (filters) filters.style.display = 'flex';
    if (docHeader) docHeader.style.display = 'block';
    
    // Devolve o formulário para a aba original de Nova OS
    moverFormularioPara('tab-nova');
}

/**
 * Alterna a aba ativa no dashboard.
 * Carrega dinamicamente os dados da seção selecionada e gerencia o formulário.
 * @param {string} tabId — ID da seção a ativar ('tab-nova', 'tab-historico' ou 'tab-usuarios')
 */
function trocarAba(tabId) {
    document.querySelectorAll('.tab').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(sec => sec.classList.remove('active'));

    const btn = document.querySelector(`.tab[data-tab="${tabId}"]`);
    const sec = document.getElementById(tabId);
    if (btn) btn.classList.add('active');
    if (sec) sec.classList.add('active');

    // Restaura a visualização da listagem do histórico e devolve o form para a tab-nova
    restaurarHistoricoParaListagem();

    if (tabId === 'tab-historico') {
        carregarSolicitacoes();
    } else if (tabId === 'tab-nova') {
        limparFormulario(); // Garante formulário limpo sempre que clicar em Nova OS
    } else if (tabId === 'tab-usuarios') {
        carregarUsuarios();
    }
}

/**
 * Reseta a interface inteira para a tela inicial (Nova Solicitação).
 * Vinculado ao clique no logotipo "Quicker Compras" no topo.
 */
function resetarParaInicio() {
    limparFormulario();
    trocarAba('tab-nova');
    _mostrarToast('Interface reiniciada para Nova Solicitação.', 'info');
}

// ═══════════════════════════════════════════════════════════════════════════
// CONTROLE DE ESTADO DA TELA (Criação vs. Edição)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Alterna a interface entre o modo de Nova Solicitação e Edição de O.S.
 * @param {'criacao'|'edicao'} modo
 * @param {object|null} [osData=null]
 */
function setModoVisualizacao(modo, osData = null) {
    const btnAbrir     = document.getElementById('btn-abrir-os');
    const btnAtualizar = document.getElementById('btn-atualizar-os');
    const btnExportar  = document.getElementById('btn-exportar-pdf');
    const statusWrap   = document.getElementById('header-status-container');
    const selectStatus = document.getElementById('select-status-form');
    const docOsNumber  = document.getElementById('doc-os-number');

    if (modo === 'edicao' && osData) {
        solicitacaoAtualId = osData.id;

        // Botões
        if (btnAbrir)     btnAbrir.style.display     = 'none';
        if (btnAtualizar) btnAtualizar.style.display = 'inline-flex';
        if (btnExportar)  btnExportar.style.display  = 'inline-flex';

        // Drop-down de Status
        if (statusWrap)   statusWrap.style.display   = 'block';
        if (selectStatus && osData.status) {
            selectStatus.value = osData.status;
            _aplicarCorStatus(selectStatus);
        }

        // Título com número da O.S.
        if (docOsNumber) {
            docOsNumber.textContent   = `— O.S. #${String(osData.id).padStart(3, '0')}`;
            docOsNumber.style.display = 'inline';
        }
    } else {
        // Modo Criação (Nova Solicitação)
        solicitacaoAtualId = null;

        // Botões
        if (btnAbrir)     btnAbrir.style.display     = 'inline-flex';
        if (btnAtualizar) btnAtualizar.style.display = 'none';
        if (btnExportar)  btnExportar.style.display  = 'none';

        // Drop-down de Status oculta por padrão
        if (statusWrap)   statusWrap.style.display   = 'none';
        if (selectStatus) {
            selectStatus.value = 'ABERTA';
            _aplicarCorStatus(selectStatus);
        }

        // Título sem identificador
        if (docOsNumber) {
            docOsNumber.textContent   = '';
            docOsNumber.style.display = 'none';
        }
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// MANIPULAÇÃO DA TABELA DE MATERIAIS (Formulário)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Adiciona uma nova linha de material no corpo da tabela do formulário.
 * @param {object|null} [dados=null] — Objeto com { material, descricao, un, qtd }
 */
function addLinha(dados = null) {
    const tbody = document.getElementById('tbody-materiais');
    if (!tbody) return;

    const rowId = `row-mat-${contador}`;
    const tr = document.createElement('tr');
    tr.id = rowId;

    const nome = dados?.material || '';
    const desc = dados?.descricao || '';
    const un   = (dados?.un || 'UN').toUpperCase();
    const qtd  = dados?.qtd !== undefined ? dados.qtd : 1;

    tr.innerHTML = `
        <td class="row-index">${contador}</td>
        <td><input type="text" name="material_nome[]" placeholder="Ex: MiniDio" value="${_escAttr(nome)}" required></td>
        <td><input type="text" name="material_desc[]" placeholder="Ex: 4 ou 6 FO" value="${_escAttr(desc)}" required></td>
        <td>
            <select name="material_un[]" class="short-input">
                <option value="UN" ${un === 'UN' ? 'selected' : ''}>UN</option>
                <option value="CX" ${un === 'CX' ? 'selected' : ''}>CX</option>
                <option value="M"  ${un === 'M'  ? 'selected' : ''}>M</option>
                <option value="PC" ${un === 'PC' || un === 'PÇ' ? 'selected' : ''}>PÇ</option>
                <option value="KG" ${un === 'KG' ? 'selected' : ''}>KG</option>
            </select>
        </td>
        <td><input type="number" name="material_qtd[]" value="${qtd}" min="1" class="short-input" required style="text-align:right;"></td>
        <td class="hide-on-export" style="text-align:center;">
            <button type="button" class="btn-del-row" title="Remover item"
                    onclick="removerLinha('${rowId}')">X</button>
        </td>
    `;

    tbody.appendChild(tr);
    contador++;
    _reordenarIndices();
    _atualizarContador();
}

/**
 * Remove uma linha da tabela pelo seu ID e reordena os índices visuais.
 * @param {string} rowId — ID do <tr> a ser removido.
 */
function removerLinha(rowId) {
    const row = document.getElementById(rowId);
    if (row) {
        row.remove();
        _reordenarIndices();
        _atualizarContador();
    }
}

/** @private Reordena a coluna "#" de todas as linhas restantes. */
function _reordenarIndices() {
    document.querySelectorAll('#tbody-materiais tr').forEach((tr, i) => {
        const td = tr.querySelector('.row-index');
        if (td) td.textContent = i + 1;
    });
}

/** @private Atualiza o badge de contagem de materiais. */
function _atualizarContador() {
    const el = document.getElementById('item-counter');
    if (!el) return;
    const total = document.querySelectorAll('#tbody-materiais tr').length;
    el.textContent = `${total} item(ns) adicionado(s)`;
}

/**
 * Coleta os materiais da tabela em formato de array de objetos.
 * @returns {Array<{material: string, descricao: string, un: string, qtd: number}>}
 * @private
 */
function _coletarMateriais() {
    const materiais = [];
    document.querySelectorAll('#tbody-materiais tr').forEach(tr => {
        const nome = tr.querySelector('input[name="material_nome[]"]')?.value.trim();
        const desc = tr.querySelector('input[name="material_desc[]"]')?.value.trim() || '';
        const un   = tr.querySelector('select[name="material_un[]"]')?.value || 'UN';
        const qtd  = parseInt(tr.querySelector('input[name="material_qtd[]"]')?.value, 10) || 1;

        if (nome) {
            materiais.push({ material: nome, descricao: desc, un, qtd });
        }
    });
    return materiais;
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS DE STATUS — Classe CSS por estado
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Retorna a classe CSS correspondente ao status.
 * @param {string} status
 * @returns {string}
 */
function _classeStatus(status) {
    const s = (status || '').toUpperCase().trim();
    if (s === 'EM ANDAMENTO') return 'status-andamento';
    if (s === 'FINALIZADA')   return 'status-finalizada';
    return 'status-aberta';
}

/**
 * Aplica a classe de cor ao <select> de status do formulário.
 * @param {HTMLSelectElement} select
 */
function _aplicarCorStatus(select) {
    select.classList.remove('status-aberta', 'status-andamento', 'status-finalizada');
    select.classList.add(_classeStatus(select.value));
}

// ═══════════════════════════════════════════════════════════════════════════
// TOAST — Feedback visual
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Exibe uma notificação toast no canto inferior direito.
 * @param {string} mensagem — Texto a exibir.
 * @param {'success'|'error'|'info'} tipo — Tipo visual do toast.
 * @param {number} [duracao=3500] — Tempo em ms até auto-remover.
 */
function _mostrarToast(mensagem, tipo = 'info', duracao = 3500) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${tipo}`;
    toast.textContent = mensagem;

    container.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('removing');
        toast.addEventListener('animationend', () => toast.remove());
    }, duracao);
}

// ═══════════════════════════════════════════════════════════════════════════
// INTEGRAÇÃO COM API — FLUXO DE CRIAÇÃO E ATUALIZAÇÃO DE O.S.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * FLUXO DE CRIAÇÃO:
 * Dispara o POST /api/solicitacoes.
 * Ao sucesso, exibe confirm: se sim, ativa modo de edição (liberando PDF);
 * se não, limpa o formulário e retorna ao estado inicial.
 */
async function abrirOS() {
    const destino       = document.getElementById('destino')?.value.trim();
    const setor         = document.getElementById('setor')?.value.trim();
    const objetivo      = document.getElementById('objetivo')?.value.trim();
    const justificativa = document.getElementById('justificativa')?.value.trim();
    const observacoes   = document.getElementById('observacoes')?.value.trim();
    const dataCriacao   = document.getElementById('data-solicitacao')?.value;

    if (!destino || !objetivo) {
        _mostrarToast('Preencha os campos Destino e Objetivo.', 'error');
        return;
    }

    const materiais = _coletarMateriais();
    if (materiais.length === 0) {
        _mostrarToast('Adicione pelo menos um material com nome preenchido.', 'error');
        return;
    }

    const payload = {
        destino,
        setor: setor || null,
        objetivo,
        justificativa: justificativa || null,
        observacoes: observacoes || null,
        materiais,
        data_criacao: dataCriacao || null,
    };

    try {
        const response = await fetch(API_BASE, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `Erro HTTP ${response.status}`);
        }

        const novaOS = await response.json();
        _atualizarBadgeHistorico();

        // 1. PRIMEIRO: Limpa o formulário (retornando ao estado inicial)
        limparFormulario();

        // 2. LOGO EM SEGUIDA: Exibir confirm
        const osNumFormatado = String(novaOS.id).padStart(3, '0');
        const desejaExportar = confirm(`O.S. #${osNumFormatado} gerada com sucesso! Deseja exportar o PDF agora?`);

        // 3. Se SIM: Injeta os dados da recém-criada O.S. e dispara o PDF silenciosamente
        if (desejaExportar) {
            await exportarPDF(novaOS);
        }

    } catch (error) {
        console.error('[abrirOS]', error);
        _mostrarToast(`Falha ao abrir O.S.: ${error.message}`, 'error');
    }
}

/**
 * FLUXO DE ATUALIZAÇÃO:
 * Dispara o PUT /api/solicitacoes/{id} com os materiais atualizados (linhas adicionadas/removidas)
 * e atualiza o status caso tenha sido modificado.
 */
async function atualizarOS() {
    if (!solicitacaoAtualId) {
        _mostrarToast('Nenhuma O.S. carregada para atualização.', 'error');
        return;
    }

    const destino       = document.getElementById('destino')?.value.trim();
    const setor         = document.getElementById('setor')?.value.trim();
    const objetivo      = document.getElementById('objetivo')?.value.trim();
    const justificativa = document.getElementById('justificativa')?.value.trim();
    const observacoes   = document.getElementById('observacoes')?.value.trim();

    if (!destino || !objetivo) {
        _mostrarToast('Preencha os campos Destino e Objetivo.', 'error');
        return;
    }

    const materiais = _coletarMateriais();
    if (materiais.length === 0) {
        _mostrarToast('A O.S. deve conter pelo menos um material.', 'error');
        return;
    }

    const payload = {
        destino,
        setor: setor || null,
        objetivo,
        justificativa: justificativa || null,
        observacoes: observacoes || null,
        materiais,
    };

    try {
        // 1. Atualizar dados cadastrais e lista de materiais
        const response = await fetch(`${API_BASE}/${solicitacaoAtualId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });

        if (response.status === 403) {
            const err = await response.json().catch(() => ({}));
            window.alert(err.detail || 'Você não tem permissão para editar uma O.S. criada por outro usuário.');
            return;
        }

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `Erro HTTP ${response.status}`);
        }

        const osAtualizada = await response.json();

        // 2. Se status do formulário for EM ANDAMENTO ou FINALIZADA, sincronizar
        const selectStatus = document.getElementById('select-status-form');
        if (selectStatus && selectStatus.value !== osAtualizada.status) {
            const novoStatus = selectStatus.value;
            if (novoStatus === 'EM ANDAMENTO' || novoStatus === 'FINALIZADA') {
                const respStatus = await fetch(`${API_BASE}/${solicitacaoAtualId}/status`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ status: novoStatus }),
                });

                if (respStatus.status === 403) {
                    const err = await respStatus.json().catch(() => ({}));
                    window.alert(err.detail || 'Você não tem permissão para editar uma O.S. criada por outro usuário.');
                    return;
                }

                if (respStatus.ok) {
                    const osComStatus = await respStatus.json();
                    osAtualizada.status = osComStatus.status;
                }
            }
        }

        _mostrarToast(`O.S. #${solicitacaoAtualId} atualizada com sucesso!`, 'success');
        setModoVisualizacao('edicao', osAtualizada);
        _atualizarBadgeHistorico();

    } catch (error) {
        console.error('[atualizarOS]', error);
        _mostrarToast(`Falha ao atualizar O.S.: ${error.message}`, 'error');
    }
}

/** Compatibilidade retroativa */
const salvarSolicitacao = abrirOS;

// ═══════════════════════════════════════════════════════════════════════════
// FLUXO DE EDIÇÃO VIA HISTÓRICO
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Preenche o formulário com os dados de uma O.S. existente.
 * @param {object} s — Dados completos da solicitação
 */
function _preencherFormulario(s) {
    const dataInput   = document.getElementById('data-solicitacao');
    const solicitante = document.getElementById('solicitante');
    const destino     = document.getElementById('destino');
    const setor       = document.getElementById('setor');
    const objetivo    = document.getElementById('objetivo');
    const justif      = document.getElementById('justificativa');
    const obs         = document.getElementById('observacoes');
    const tbody       = document.getElementById('tbody-materiais');

    if (dataInput && s.data_criacao) dataInput.value = s.data_criacao;
    if (solicitante) {
        solicitante.value = s.solicitante_nome || solicitante.value;
    }
    if (destino)  destino.value  = s.destino || '';
    if (setor)    setor.value    = s.setor || '';
    if (objetivo) objetivo.value = s.objetivo || '';
    if (justif)   justif.value   = s.justificativa || '';
    if (obs)      obs.value      = s.observacoes || '';

    // Renderizar materiais existentes
    if (tbody) {
        tbody.innerHTML = '';
        contador = 1;
        if (Array.isArray(s.materiais) && s.materiais.length > 0) {
            s.materiais.forEach(mat => addLinha(mat));
        } else {
            addLinha();
        }
    }
}

/**
 * Carrega uma O.S. pelo ID para edição a partir do Histórico.
 * @param {number} id — ID da solicitação selecionada
 */
async function carregarParaEdicao(id) {
    let os = solicitacoesCache.find(item => item.id === id);

    if (!os) {
        try {
            const resp = await fetch(API_BASE);
            if (resp.ok) {
                const list = await resp.json();
                solicitacoesCache = list;
                os = list.find(item => item.id === id);
            }
        } catch (err) {
            console.error('[carregarParaEdicao] Erro ao buscar lista:', err);
        }
    }

    if (!os) {
        _mostrarToast(`Solicitação #${id} não encontrada.`, 'error');
        return;
    }

    _preencherFormulario(os);
    setModoVisualizacao('edicao', os);
    
    // MUDANÇA: Exibir o formulário na aba de Histórico, escondendo a lista temporariamente
    moverFormularioPara('tab-historico');
    
    const wrapper = document.getElementById('historico-tabela-wrapper');
    const filters = document.querySelector('.historico-filters');
    const docHeader = document.querySelector('#tab-historico .doc-header');
    if (wrapper) wrapper.style.display = 'none';
    if (filters) filters.style.display = 'none';
    if (docHeader) docHeader.style.display = 'none';

    _mostrarToast(`O.S. #${id} carregada no formulário.`, 'info');
    window.scrollTo(0, 0);
}

// ═══════════════════════════════════════════════════════════════════════════
// FILTROS E LISTAGEM DO HISTÓRICO
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Aplica filtro de status no histórico e atualiza a interface.
 * @param {string} status — '' (Todas) ou 'ABERTA' | 'EM ANDAMENTO' | 'FINALIZADA'
 */
function filtrarHistorico(status) {
    filtroStatusAtual = status || '';

    // Atualiza botões visuais de filtro
    document.querySelectorAll('.filter-btn').forEach(btn => {
        const btnStatus = btn.getAttribute('data-status') || '';
        if (btnStatus === filtroStatusAtual) {
            btn.classList.add('active');
            btn.style.backgroundColor = 'var(--accent-primary)';
            btn.style.color = '#ffffff';
            btn.style.borderColor = 'var(--accent-primary)';
        } else {
            btn.classList.remove('active');
            btn.style.backgroundColor = 'transparent';
            btn.style.color = 'var(--text-secondary)';
            btn.style.borderColor = 'var(--border-color)';
        }
    });

    carregarSolicitacoes(filtroStatusAtual);
}

/**
 * Busca as solicitações via GET passando o query parameter ?status= caso informado.
 * Renderiza o solicitante_nome na tabela.
 * @param {string|null} [statusFiltro=null]
 */
async function carregarSolicitacoes(statusFiltro = null) {
    const loading = document.getElementById('historico-loading');
    const vazio   = document.getElementById('historico-vazio');
    const wrapper = document.getElementById('historico-tabela-wrapper');
    const tbody   = document.getElementById('tbody-historico');

    if (statusFiltro !== null) {
        filtroStatusAtual = statusFiltro;
    }

    if (loading) loading.style.display = '';
    if (vazio)   vazio.style.display   = 'none';
    if (wrapper) wrapper.style.display = 'none';

    try {
        let url = API_BASE;
        if (filtroStatusAtual) {
            url += `?status=${encodeURIComponent(filtroStatusAtual)}`;
        }

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Erro HTTP ${response.status}`);
        }

        const solicitacoes = await response.json();
        solicitacoesCache = solicitacoes;

        const badge = document.getElementById('tab-count-badge');
        if (badge) badge.textContent = solicitacoes.length;

        if (solicitacoes.length === 0) {
            if (loading) loading.style.display = 'none';
            if (vazio)   vazio.style.display   = '';
            return;
        }

        tbody.innerHTML = '';
        for (const s of solicitacoes) {
            const tr = document.createElement('tr');
            const statusClass = _classeStatus(s.status);
            tr.style.cursor = 'pointer';

            tr.innerHTML = `
                <td><span class="os-id">#${String(s.id).padStart(3, '0')}</span></td>
                <td>${s.data_criacao || '—'}</td>
                <td><strong>${_esc(s.solicitante_nome || '—')}</strong></td>
                <td>${_esc(s.destino)}</td>
                <td>${_esc(s.objetivo)}</td>
                <td>
                    <select class="select-status-sm ${statusClass}"
                            onchange="_aplicarCorStatusSm(this); atualizarStatus(${s.id}, this.value)"
                            onclick="event.stopPropagation();"
                            data-os-id="${s.id}">
                        <option value="ABERTA"       ${s.status === 'ABERTA'       ? 'selected' : ''}>ABERTA</option>
                        <option value="EM ANDAMENTO" ${s.status === 'EM ANDAMENTO' ? 'selected' : ''}>EM ANDAMENTO</option>
                        <option value="FINALIZADA"   ${s.status === 'FINALIZADA'   ? 'selected' : ''}>FINALIZADA</option>
                    </select>
                </td>
                <td>
                    <div class="actions-cell">
                        <button class="btn-action-sm" title="Editar O.S."
                                onclick="event.stopPropagation(); carregarParaEdicao(${s.id})">
                            Editar
                        </button>
                        <button class="btn-action-sm danger" title="Excluir O.S."
                                onclick="event.stopPropagation(); deletarSolicitacao(${s.id})">
                            Excluir
                        </button>
                    </div>
                </td>
            `;

            tr.addEventListener('click', (e) => {
                if (e.target.closest('button') || e.target.closest('select')) return;
                carregarParaEdicao(s.id);
            });

            tbody.appendChild(tr);
        }

        if (loading) loading.style.display = 'none';
        if (wrapper) wrapper.style.display = '';

    } catch (error) {
        console.error('[carregarSolicitacoes]', error);
        if (loading) loading.style.display = 'none';
        _mostrarToast(`Falha ao carregar histórico: ${error.message}`, 'error');
    }
}

/**
 * Atualiza o status de uma solicitação via PUT dedicado.
 * @param {number} id — ID da solicitação.
 * @param {string} novoStatus — Novo valor de status.
 */
async function atualizarStatus(id, novoStatus) {
    try {
        const response = await fetch(`${API_BASE}/${id}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: novoStatus }),
        });

        if (response.status === 403) {
            const err = await response.json().catch(() => ({}));
            window.alert(err.detail || 'Você não tem permissão para editar uma O.S. criada por outro usuário.');
            carregarSolicitacoes(filtroStatusAtual);
            return;
        }

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `Erro HTTP ${response.status}`);
        }

        _mostrarToast(`O.S. #${id} → ${novoStatus}`, 'success');

        if (solicitacaoAtualId === id) {
            const selectForm = document.getElementById('select-status-form');
            if (selectForm) {
                selectForm.value = novoStatus;
                _aplicarCorStatus(selectForm);
            }
        }

    } catch (error) {
        console.error('[atualizarStatus]', error);
        _mostrarToast(`Falha ao atualizar status: ${error.message}`, 'error');
        carregarSolicitacoes(filtroStatusAtual);
    }
}

/**
 * Exclui uma solicitação via DELETE (com confirmação).
 * @param {number} id — ID da solicitação.
 */
async function deletarSolicitacao(id) {
    if (!confirm(`Excluir permanentemente a O.S. #${id}?`)) return;

    try {
        const response = await fetch(`${API_BASE}/${id}`, {
            method: 'DELETE',
        });

        if (response.status === 403) {
            const err = await response.json().catch(() => ({}));
            window.alert(err.detail || 'Você não tem permissão para excluir esta O.S.');
            return;
        }

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `Erro HTTP ${response.status}`);
        }

        _mostrarToast(`O.S. #${id} excluída.`, 'info');

        if (solicitacaoAtualId === id) {
            limparFormulario();
        }

        carregarSolicitacoes(filtroStatusAtual);

    } catch (error) {
        console.error('[deletarSolicitacao]', error);
        _mostrarToast(`Falha ao excluir: ${error.message}`, 'error');
    }
}

/**
 * Busca a contagem de solicitações para atualizar o badge da aba.
 * @private
 */
async function _atualizarBadgeHistorico() {
    try {
        const response = await fetch(API_BASE);
        if (response.ok) {
            const data = await response.json();
            const badge = document.getElementById('tab-count-badge');
            if (badge) badge.textContent = data.length;
        }
    } catch { /* silencioso */ }
}

// ═══════════════════════════════════════════════════════════════════════════
// GESTÃO DE USUÁRIOS (APENAS ADMINISTRADOR)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Busca todos os usuários via GET e renderiza na tabela.
 */
async function carregarUsuarios() {
    const loading = document.getElementById('usuarios-loading');
    const tbody   = document.getElementById('tbody-usuarios');
    const counter = document.getElementById('usuarios-counter');
    if (!tbody) return;

    if (loading) loading.style.display = '';

    try {
        const response = await fetch(API_USUARIOS);
        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${response.status}`);
        }

        const usuarios = await response.json();
        if (counter) counter.textContent = `${usuarios.length} usuário(s)`;

        tbody.innerHTML = '';
        usuarios.forEach(u => {
            const tr = document.createElement('tr');
            const isInativo = (u.role || '').toLowerCase() === 'inativo';
            const statusClass = isInativo ? 'status-andamento' : 'status-aberta';
            const statusLabel = isInativo ? 'INATIVO' : 'ATIVO';

            tr.innerHTML = `
                <td><span class="os-id">#${String(u.id).padStart(3, '0')}</span></td>
                <td><strong>${_esc(u.username)}</strong></td>
                <td><span class="role-tag">${_esc(u.role)}</span></td>
                <td><span class="badge-status ${statusClass}">${statusLabel}</span></td>
                <td>
                    <div class="actions-cell">
                        <button type="button" class="btn-action-sm" title="Editar"
                                onclick="editarUsuario(${u.id}, '${_escAttr(u.username)}', '${_escAttr(u.role)}')">
                            Editar
                        </button>
                        <button type="button" class="btn-action-sm ${isInativo ? '' : 'danger'}" title="${isInativo ? 'Ativar' : 'Inativar'}"
                                onclick="alternarStatusUsuario(${u.id}, '${_escAttr(u.role)}')">
                            ${isInativo ? 'Ativar' : 'Inativar'}
                        </button>
                        <button type="button" class="btn-action-sm danger" title="Excluir"
                                onclick="deletarUsuario(${u.id})">
                            Excluir
                        </button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });

    } catch (err) {
        console.error('[carregarUsuarios]', err);
        _mostrarToast(`Falha ao carregar usuários: ${err.message}`, 'error');
    } finally {
        if (loading) loading.style.display = 'none';
    }
}

/**
 * Salva novo usuário (POST) ou atualiza existente (PUT).
 */
async function salvarUsuario() {
    const idInput   = document.getElementById('usuario-id');
    const userIn    = document.getElementById('usuario-username');
    const passIn    = document.getElementById('usuario-password');
    const roleIn    = document.getElementById('usuario-role');

    const id        = idInput?.value ? parseInt(idInput.value, 10) : null;
    const username  = userIn?.value.trim();
    const password  = passIn?.value.trim();
    const role      = roleIn?.value;

    if (!username) {
        _mostrarToast('Informe o nome de usuário.', 'error');
        return;
    }

    if (!id && (!password || password.length < 6)) {
        _mostrarToast('A senha inicial é obrigatória (mínimo 6 caracteres).', 'error');
        return;
    }

    try {
        if (!id) {
            // POST - Criar usuário
            const response = await fetch(API_USUARIOS, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password, role }),
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.detail || `HTTP ${response.status}`);
            }

            _mostrarToast(`Usuário '${username}' criado com sucesso!`, 'success');
        } else {
            // PUT - Atualizar usuário
            const payload = { username, role };
            if (password) {
                payload.password = password;
            }

            const response = await fetch(`${API_USUARIOS}/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(err.detail || `HTTP ${response.status}`);
            }

            _mostrarToast(`Usuário #${id} atualizado com sucesso!`, 'success');
        }

        limparFormUsuario();
        carregarUsuarios();

    } catch (err) {
        console.error('[salvarUsuario]', err);
        _mostrarToast(`Erro ao salvar usuário: ${err.message}`, 'error');
    }
}

/**
 * Preenche o formulário de usuário para modo de edição.
 * @param {number} id
 * @param {string} username
 * @param {string} role
 */
function editarUsuario(id, username, role) {
    const idInput     = document.getElementById('usuario-id');
    const userIn      = document.getElementById('usuario-username');
    const passIn      = document.getElementById('usuario-password');
    const roleIn      = document.getElementById('usuario-role');
    const titulo      = document.getElementById('form-usuario-titulo');
    const btnSalvar   = document.getElementById('btn-salvar-usuario');
    const btnCancelar = document.getElementById('btn-cancelar-usuario');

    if (idInput)   idInput.value   = id;
    if (userIn)    userIn.value    = username;
    if (passIn)    passIn.value    = '';
    if (roleIn)    roleIn.value    = role;
    if (titulo)    titulo.textContent = `Editar Usuário #${id} (${username})`;
    if (btnSalvar) btnSalvar.textContent = 'Salvar Alterações';
    if (btnCancelar) btnCancelar.style.display = 'inline-flex';

    userIn?.focus();
}

/**
 * Alterna a role de um usuário entre ativo ('solicitante') e 'inativo' via PUT.
 * @param {number} id
 * @param {string} roleAtual
 */
async function alternarStatusUsuario(id, roleAtual) {
    const novaRole = (roleAtual || '').toLowerCase() === 'inativo' ? 'solicitante' : 'inativo';
    const acao = novaRole === 'inativo' ? 'inativar' : 'ativar';

    if (!confirm(`Deseja realmente ${acao} este usuário?`)) return;

    try {
        const response = await fetch(`${API_USUARIOS}/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: novaRole }),
        });

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${response.status}`);
        }

        _mostrarToast(`Usuário #${id} ${acao === 'inativar' ? 'inativado' : 'ativado'} com sucesso.`, 'success');
        carregarUsuarios();
    } catch (err) {
        console.error('[alternarStatusUsuario]', err);
        _mostrarToast(`Erro ao alterar status: ${err.message}`, 'error');
    }
}

/**
 * Remove permanentemente um usuário via DELETE.
 * @param {number} id
 */
async function deletarUsuario(id) {
    if (!confirm(`Excluir permanentemente o usuário #${id}?`)) return;

    try {
        const response = await fetch(`${API_USUARIOS}/${id}`, {
            method: 'DELETE',
        });

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${response.status}`);
        }

        _mostrarToast(`Usuário #${id} excluído com sucesso.`, 'info');
        carregarUsuarios();
    } catch (err) {
        console.error('[deletarUsuario]', err);
        _mostrarToast(`Erro ao excluir: ${err.message}`, 'error');
    }
}

/**
 * Reseta o formulário de usuário para criação.
 */
function limparFormUsuario() {
    const idInput     = document.getElementById('usuario-id');
    const userIn      = document.getElementById('usuario-username');
    const passIn      = document.getElementById('usuario-password');
    const roleIn      = document.getElementById('usuario-role');
    const titulo      = document.getElementById('form-usuario-titulo');
    const btnSalvar   = document.getElementById('btn-salvar-usuario');
    const btnCancelar = document.getElementById('btn-cancelar-usuario');

    if (idInput)   idInput.value   = '';
    if (userIn)    userIn.value    = '';
    if (passIn)    passIn.value    = '';
    if (roleIn)    roleIn.value    = 'solicitante';
    if (titulo)    titulo.textContent = 'Cadastrar Novo Usuário';
    if (btnSalvar) btnSalvar.textContent = 'Salvar Usuário';
    if (btnCancelar) btnCancelar.style.display = 'none';
}

/**
 * Altera a própria senha do usuário logado (usuários não-admin).
 * Dispõe PUT /api/usuarios/{id} com apenas o campo password.
 * Exibe toast de sucesso e limpa o campo em seguida.
 */
async function alterarPropriaSenha() {
    const senhaInput = document.getElementById('nova-senha');
    const idEl       = document.getElementById('current-user-id');

    const novaSenha = senhaInput?.value.trim();
    const userId    = idEl ? parseInt(idEl.dataset.id, 10) : null;

    if (!novaSenha || novaSenha.length < 6) {
        _mostrarToast('A nova senha deve ter no mínimo 6 caracteres.', 'error');
        return;
    }

    if (!userId) {
        _mostrarToast('Erro: ID do usuário não encontrado.', 'error');
        return;
    }

    try {
        const response = await fetch(`${API_USUARIOS}/${userId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: novaSenha }),
        });

        if (response.status === 403) {
            const err = await response.json().catch(() => ({}));
            _mostrarToast(err.detail || 'Acesso negado.', 'error');
            return;
        }

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.detail || `HTTP ${response.status}`);
        }

        _mostrarToast('Senha alterada com sucesso!', 'success');
        if (senhaInput) senhaInput.value = '';

    } catch (err) {
        console.error('[alterarPropriaSenha]', err);
        _mostrarToast(`Erro ao alterar senha: ${err.message}`, 'error');
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// FORMULÁRIO — Limpar / Reset (Retorna para Estado de Nova Solicitação)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Limpa todos os campos do formulário e restaura o estado inicial de Nova Solicitação.
 */
function limparFormulario() {
    const destino     = document.getElementById('destino');
    const setor       = document.getElementById('setor');
    const objetivo    = document.getElementById('objetivo');
    const justif      = document.getElementById('justificativa');
    const obs         = document.getElementById('observacoes');
    const dataInput   = document.getElementById('data-solicitacao');
    const tbody       = document.getElementById('tbody-materiais');

    if (destino)  destino.value  = '';
    if (setor)    setor.value    = '';
    if (objetivo) objetivo.value = '';
    if (justif)   justif.value   = '';
    if (obs)      obs.value      = '';

    if (dataInput) {
        dataInput.value = new Date().toISOString().slice(0, 10);
    }

    // Limpar tabela e recriar uma linha vazia
    if (tbody) tbody.innerHTML = '';
    contador = 1;
    addLinha();

    // Restaura visual para o modo de criação
    setModoVisualizacao('criacao');
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS DOM
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Aplica a classe de cor nos selects de status menores (tabela do histórico).
 * @param {HTMLSelectElement} select
 */
function _aplicarCorStatusSm(select) {
    select.classList.remove('status-aberta', 'status-andamento', 'status-finalizada');
    select.classList.add(_classeStatus(select.value));
}

/**
 * Escapa caracteres HTML para texto simples.
 * @param {string} str
 * @returns {string}
 * @private
 */
function _esc(str) {
    if (!str) return '—';
    const el = document.createElement('span');
    el.textContent = str;
    return el.innerHTML;
}

/**
 * Escapa caracteres HTML para atributos de input.
 * @param {*} val
 * @returns {string}
 * @private
 */
function _escAttr(val) {
    if (val === null || val === undefined) return '';
    return String(val)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPORTAÇÃO PARA PDF (BASEADA EM TEMPLATE IMPRESSO)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Injeta os dados da O.S. no template de impressão (#pdf-print-template).
 * Suporta injeção direta via objeto da O.S. (ex: recém-criada) ou fallback
 * para os valores atuais do formulário (#form-estoque).
 * @param {object|null} [dadosOS=null] — Objeto da O.S. ou null para ler do formulário.
 */
function injetarDadosPDF(dadosOS = null) {
    const printNumero   = document.getElementById('print-os-numero');
    const printStatus   = document.getElementById('print-os-status');
    const printData     = document.getElementById('print-data');
    const printSol      = document.getElementById('print-solicitante');
    const printDest     = document.getElementById('print-destino');
    const printSetor    = document.getElementById('print-setor');
    const printObj      = document.getElementById('print-objetivo');
    const printJust     = document.getElementById('print-justificativa');
    const printObs      = document.getElementById('print-observacoes');
    const printSigSol   = document.getElementById('print-sig-solicitante');
    const printTbody    = document.getElementById('print-tbody-materiais');

    let osId, status, dataSol, solicitante, destino, setor, objetivo, justificativa, observacoes, materiais;

    if (dadosOS) {
        osId          = dadosOS.id;
        status        = (dadosOS.status || 'ABERTA').toUpperCase();
        dataSol       = dadosOS.data_criacao || '';
        solicitante   = dadosOS.solicitante_nome || document.getElementById('solicitante')?.value || '';
        destino       = dadosOS.destino || '';
        setor         = dadosOS.setor || '';
        objetivo      = dadosOS.objetivo || '';
        justificativa = dadosOS.justificativa || '';
        observacoes   = dadosOS.observacoes || '';
        materiais     = Array.isArray(dadosOS.materiais) ? dadosOS.materiais : [];
    } else {
        osId          = solicitacaoAtualId;
        const sel     = document.getElementById('select-status-form');
        status        = (sel ? sel.value : 'ABERTA').toUpperCase();
        dataSol       = document.getElementById('data-solicitacao')?.value || '';
        solicitante   = document.getElementById('solicitante')?.value || '';
        destino       = document.getElementById('destino')?.value || '';
        setor         = document.getElementById('setor')?.value || '';
        objetivo      = document.getElementById('objetivo')?.value || '';
        justificativa = document.getElementById('justificativa')?.value || '';
        observacoes   = document.getElementById('observacoes')?.value || '';
        materiais     = _coletarMateriais();
    }

    let dataFormatada = dataSol;
    if (dataSol && dataSol.includes('-')) {
        const [ano, mes, dia] = dataSol.split('-');
        dataFormatada = `${dia}/${mes}/${ano}`;
    }

    const osLabel = osId ? `#${String(osId).padStart(3, '0')}` : 'S/N (NOVA)';
    if (printNumero) printNumero.textContent = osLabel;

    if (printStatus) {
        printStatus.textContent = status;
        printStatus.className = 'pdf-status-tag ' + _classeStatus(status);
    }

    if (printData)   printData.textContent   = dataFormatada || '—';
    if (printSol)    printSol.textContent    = solicitante || '—';
    if (printDest)   printDest.textContent   = destino || '—';
    if (printSetor)  printSetor.textContent  = setor || '—';
    if (printObj)    printObj.textContent    = objetivo || '—';
    if (printJust)   printJust.textContent   = justificativa || '—';
    if (printObs)    printObs.textContent    = observacoes || '—';
    if (printSigSol) printSigSol.textContent = solicitante || '';

    // Renderizar tabela de materiais no template impresso
    if (printTbody) {
        printTbody.innerHTML = '';
        if (materiais.length === 0) {
            printTbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; padding: 12px; color: #555;">
                        Nenhum material adicionado.
                    </td>
                </tr>
            `;
        } else {
            materiais.forEach((mat, idx) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="text-align: center;">${idx + 1}</td>
                    <td><strong>${_esc(mat.material)}</strong></td>
                    <td>${_esc(mat.descricao || '—')}</td>
                    <td style="text-align: center;">${_esc(mat.un || 'UN')}</td>
                    <td style="text-align: right;">${mat.qtd}</td>
                `;
                printTbody.appendChild(tr);
            });
        }
    }
}

/**
 * Verifica se o conteúdo interno de uma .pdf-page ultrapassa sua altura útil A4.
 * @param {HTMLElement} page
 * @returns {boolean}
 */
function _paginaTransborda(page) {
    return page.scrollHeight > page.clientHeight + 1;
}

/**
 * Cria uma folha A4 de continuação (.pdf-page.pdf-page--cont) com:
 * - Cabeçalho compacto institucional (O.S. + CONTINUAÇÃO)
 * - Título da lista e <thead> clonados da página 1
 * - <tbody> vazio para receber os itens restantes
 * - Rodapé institucional clonado da página 1
 * @param {HTMLElement} template
 * @param {HTMLElement} pagina1
 * @returns {HTMLElement}
 */
function _criarPaginaContinuacao(template, pagina1) {
    const osNum = document.getElementById('print-os-numero')?.textContent?.trim() || '—';

    const page = document.createElement('div');
    page.className = 'pdf-page pdf-page--cont';

    // Cabeçalho compacto
    const contHeader = document.createElement('div');
    contHeader.className = 'pdf-cont-header';

    const brand = document.createElement('span');
    brand.className = 'pdf-cont-brand';
    brand.textContent = 'QUICKER TELECOM';

    const info = document.createElement('span');
    info.className = 'pdf-cont-info';
    info.textContent = `ORDEM DE SERVIÇO ${osNum} • CONTINUAÇÃO`;

    contHeader.appendChild(brand);
    contHeader.appendChild(info);
    page.appendChild(contHeader);

    // Corpo com título da tabela e cabeçalho repetido
    const body = document.createElement('div');
    body.className = 'pdf-body-section';

    const secHeader = document.createElement('div');
    secHeader.className = 'pdf-section-header';

    const bullet = document.createElement('span');
    bullet.className = 'pdf-section-bullet';

    const secTitle = document.createElement('span');
    secTitle.className = 'pdf-section-title-text';
    secTitle.textContent = 'LISTA DE MATERIAIS E EQUIPAMENTOS (CONTINUAÇÃO)';

    secHeader.appendChild(bullet);
    secHeader.appendChild(secTitle);
    body.appendChild(secHeader);

    const table = document.createElement('table');
    table.className = 'pdf-table-items';

    const theadOriginal = pagina1.querySelector('.pdf-table-items thead');
    if (theadOriginal) {
        table.appendChild(theadOriginal.cloneNode(true));
    }
    const tbody = document.createElement('tbody');
    table.appendChild(tbody);
    body.appendChild(table);

    page.appendChild(body);

    // Rodapé institucional da folha
    const footerOriginal = pagina1.querySelector('.pdf-page-footer');
    if (footerOriginal) {
        page.appendChild(footerOriginal.cloneNode(true));
    }

    template.appendChild(page);
    return page;
}

/**
 * Restaura o template PDF ao estado original de folha única (página 1),
 * devolvendo observações e assinaturas e removendo páginas de continuação.
 * @param {HTMLElement} template
 */
function _resetarPaginacaoPDF(template) {
    const pagina1    = template.querySelector('.pdf-page');
    if (!pagina1) return;

    const body1      = pagina1.querySelector('.pdf-body-section');
    const footer1    = pagina1.querySelector('.pdf-page-footer');
    const obsBox     = template.querySelector('.pdf-obs-box');
    const signatures = template.querySelector('.pdf-signatures');

    if (obsBox && body1 && obsBox.parentNode !== body1) {
        body1.appendChild(obsBox);
    }
    if (signatures && footer1 && signatures.parentNode !== pagina1) {
        pagina1.insertBefore(signatures, footer1);
    }

    template.querySelectorAll('.pdf-page--cont').forEach((p) => p.remove());

    const pageNum1 = pagina1.querySelector('.pdf-page-num');
    if (pageNum1) pageNum1.textContent = 'Página 1 de 1';
}

/**
 * Distribui dinamicamente os itens da tabela, observações e assinaturas
 * em folhas A4 independentes (.pdf-page), garantindo respiro visual em todas
 * as páginas e ancorando as assinaturas sempre na base da última folha.
 * @param {HTMLElement} template
 * @returns {HTMLElement[]} Lista ordenada das folhas A4 prontas para captura.
 */
function _paginarPDF(template) {
    const pagina1 = template.querySelector('.pdf-page');
    if (!pagina1) return [template];

    // Se tudo já couber na folha 1, não precisa paginar
    if (!_paginaTransborda(pagina1)) {
        const pageNum = pagina1.querySelector('.pdf-page-num');
        if (pageNum) pageNum.textContent = 'Página 1 de 1';
        return [pagina1];
    }

    const tbody1     = document.getElementById('print-tbody-materiais');
    const obsBox     = template.querySelector('.pdf-obs-box');
    const signatures = template.querySelector('.pdf-signatures');

    // Retira fechamento temporariamente para distribuir os itens com precisão
    if (obsBox) obsBox.remove();
    if (signatures) signatures.remove();

    const linhas = tbody1 ? Array.from(tbody1.querySelectorAll('tr')) : [];
    if (tbody1) tbody1.innerHTML = '';

    let paginaAtual = pagina1;
    let tbodyAtual  = tbody1;

    for (const tr of linhas) {
        if (!tbodyAtual) break;
        tbodyAtual.appendChild(tr);

        if (_paginaTransborda(paginaAtual)) {
            const podeMover = tbodyAtual.children.length > 1 || paginaAtual === pagina1;
            if (podeMover) {
                tbodyAtual.removeChild(tr);
                paginaAtual = _criarPaginaContinuacao(template, pagina1);
                tbodyAtual  = paginaAtual.querySelector('.pdf-table-items tbody');
                tbodyAtual.appendChild(tr);
            }
        }
    }

    // Insere observações e assinaturas na última página atual
    const inserirFechamento = (page) => {
        const body   = page.querySelector('.pdf-body-section');
        const footer = page.querySelector('.pdf-page-footer');
        if (obsBox && body) body.appendChild(obsBox);
        if (signatures && footer) page.insertBefore(signatures, footer);
    };

    inserirFechamento(paginaAtual);

    // Se o fechamento não couber na última página, cria nova página trazendo junto
    // o último item (evita página final órfã só com assinaturas)
    if (_paginaTransborda(paginaAtual)) {
        if (obsBox) obsBox.remove();
        if (signatures) signatures.remove();

        const paginaAnterior = paginaAtual;
        const tbodyAnterior  = tbodyAtual;
        const novaPagina     = _criarPaginaContinuacao(template, pagina1);
        const novoTbody      = novaPagina.querySelector('.pdf-table-items tbody');

        let itemMovido = null;
        if (tbodyAnterior && tbodyAnterior.children.length > 1) {
            itemMovido = tbodyAnterior.lastElementChild;
            novoTbody.appendChild(itemMovido);
        } else {
            // Sem item para mover: remove cabeçalho/tabela vazios da nova folha
            novaPagina.querySelector('.pdf-section-header')?.remove();
            novaPagina.querySelector('.pdf-table-items')?.remove();
        }

        inserirFechamento(novaPagina);

        // Salvaguarda: se observação muito longa + item movido ainda transbordarem,
        // devolve o item à página anterior e deixa a folha final dedicada ao fechamento
        if (_paginaTransborda(novaPagina) && itemMovido && tbodyAnterior) {
            tbodyAnterior.appendChild(itemMovido);
            novaPagina.querySelector('.pdf-section-header')?.remove();
            novaPagina.querySelector('.pdf-table-items')?.remove();
        }
    }

    // Atualiza numeração "Página X de N" em todas as folhas
    const paginas = Array.from(template.querySelectorAll('.pdf-page'));
    const total   = paginas.length;
    paginas.forEach((p, idx) => {
        const numEl = p.querySelector('.pdf-page-num');
        if (numEl) numEl.textContent = `Página ${idx + 1} de ${total}`;
    });

    return paginas;
}

/**
 * Exporta o documento formal como PDF a partir do #pdf-print-template.
 * Dispara a geração de forma silenciosa sem alterar os dados da tela principal.
 * @param {object|null} [dadosOS=null] — Objeto da O.S. para injeção direta sem afetar tela.
 */
async function exportarPDF(dadosOS = null) {
    const template  = document.getElementById('pdf-print-template');
    const container = document.querySelector('.container');
    const navbar    = document.querySelector('.app-navbar');

    if (!template) {
        console.error('[exportarPDF] Elemento #pdf-print-template não encontrado.');
        _mostrarToast('Erro ao exportar PDF: template não encontrado.', 'error');
        return;
    }

    // 1. Garantir estado limpo de página única e injetar dados da O.S.
    _resetarPaginacaoPDF(template);
    injetarDadosPDF(dadosOS);

    // 2. Ocultar interface temporariamente e exibir template para medição real do DOM
    if (container) container.style.display = 'none';
    if (navbar)    navbar.style.display    = 'none';
    template.style.display = 'block';

    // 3. Forçar rolagem para o topo para evitar captura deslocada pelo html2canvas
    window.scrollTo(0, 0);

    // 4. Configurações de exportação do PDF (1 .pdf-page = 1 folha A4 exata)
    const dataHoje = new Date().toISOString().slice(0, 10);
    const osId = dadosOS?.id || solicitacaoAtualId;
    const osIdentificador = osId ? `_OS_${String(osId).padStart(3, '0')}` : '';
    const opt = {
        margin:      0,
        filename:    `solicitacao_estoque${osIdentificador}_${dataHoje}.pdf`,
        image:       { type: 'jpeg', quality: 1.0 },
        html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            logging: false,
            width: 794,
            height: 1120,
            windowWidth: 794,
            windowHeight: 1120,
            x: 0,
            y: 0,
            scrollX: 0,
            scrollY: 0
        },
        jsPDF:       { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    try {
        const paginas = _paginarPDF(template);
        let worker = html2pdf().set(opt).from(paginas[0]).toPdf();

        for (const pagina of paginas.slice(1)) {
            worker = worker
                .get('pdf')
                .then((pdf) => {
                    pdf.addPage();
                })
                .from(pagina)
                .toContainer()
                .toCanvas()
                .toPdf();
        }

        await worker.save();
        _mostrarToast('PDF exportado com sucesso!', 'success');
    } catch (err) {
        console.error('[exportarPDF] Erro ao gerar PDF:', err);
        _mostrarToast('Falha ao exportar PDF.', 'error');
    } finally {
        // 5. Restaurar o template ao estado original e devolver a tela principal intacta
        _resetarPaginacaoPDF(template);
        template.style.display = 'none';
        if (container) container.style.display = '';
        if (navbar)    navbar.style.display    = '';
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// INICIALIZAÇÃO
// ═══════════════════════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
    // Inicializa no modo Nova Solicitação
    limparFormulario();

    // Listener para o select de status do formulário
    const selectStatus = document.getElementById('select-status-form');
    if (selectStatus) {
        selectStatus.addEventListener('change', () => _aplicarCorStatus(selectStatus));
    }

    // Carregar contagem do badge
    _atualizarBadgeHistorico();
});
