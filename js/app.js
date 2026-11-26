/**
 * OmniStock V2.2 - Controlador Principal da Aplicação
 * Mobile-First, Concorrência Segura, Sincronização ao Vivo (.info/connected)
 * e Suporte a Cards Responsivos em Telas Mobile.
 */

class AppController {
  constructor() {
    this.currentTab = 'dashboard';
    this.posMode = 'SAIDA';
    this.posCart = [];
    this.productFilterChip = 'all';
    this.cashflowChartInstance = null;
    this.adjustingProductId = null;
    this.activeMovementDetail = null;

    // Scanner state
    this.html5QrCode = null;
    this.isScannerRunning = false;
    this.scannerTarget = 'pos';
    this.isContinuousScan = true;
    this.lastScannedCode = null;
    this.lastScanTime = 0;
    this.currentCameraIndex = 0;
    this.availableCameras = [];
    this.isTorchOn = false;

    // PWA & Instalação
    this.deferredPwaPrompt = null;
    this.initPwa();

    this.audioCtx = null;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.init());
    } else {
      this.init();
    }
  }

  async init() {
    this.refreshIcons();

    // Aguarda inicialização de dataService
    while (!window.dataService) {
      await new Promise(r => setTimeout(r, 25));
    }

    this.applyTheme(window.dataService.getThemePreference());

    // Monitoramento da Conexão em Tempo Real (.info/connected)
    window.dataService.onConnectionChange((isConnected) => {
      this.updateConnectionUI(isConnected);
    });

    // Observador de Autenticação Firebase
    window.dataService.initAuth((user) => {
      this.handleAuthStateChange(user);
    });

    // Sincronização Reativa ao Vivo de Produtos (Multi-Dispositivo)
    window.dataService.onProductsChange((products) => {
      // Atualiza estoque em tempo real de itens que estejam no carrinho do PDV
      if (this.posCart.length > 0) {
        this.posCart.forEach(cartItem => {
          const liveProd = products.find(p => p.id === cartItem.productId);
          if (liveProd) {
            cartItem.currentStock = Number(liveProd.quantity || 0);
          }
        });
        this.renderPosCart();
      }

      if (this.currentTab === 'products') this.renderProducts();
      if (this.currentTab === 'dashboard') this.renderDashboard();
    });

    // Sincronização Reativa ao Vivo de Movimentações (Multi-Dispositivo)
    window.dataService.onMovementsChange((movements) => {
      if (this.currentTab === 'history') this.renderHistory();
      if (this.currentTab === 'dashboard') this.renderDashboard();
    });

    // Fechamento ergonômico de modais ao tocar no backdrop externo
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          if (overlay.id === 'authModal' && !window.dataService.getCurrentUser()) return;
          if (overlay.id === 'scannerModal') {
            this.stopScanner();
          } else {
            overlay.classList.remove('active');
          }
        }
      });
    });
  }

  refreshIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  /* ==========================================================================
     INDICADOR DE CONEXÃO AO VIVO (.info/connected)
     ========================================================================== */
  updateConnectionUI(isConnected) {
    const sidebarBadge = document.getElementById('sidebarLiveSync');
    const sidebarText = document.getElementById('sidebarLiveSyncText');
    const mobileBadge = document.getElementById('mobileLiveSync');
    const mobileText = document.getElementById('mobileLiveSyncText');

    if (isConnected) {
      if (sidebarBadge) sidebarBadge.className = 'live-sync-indicator';
      if (sidebarText) sidebarText.textContent = 'Sincronizado ao vivo';
      if (mobileBadge) mobileBadge.className = 'live-sync-indicator';
      if (mobileText) mobileText.textContent = 'Ao vivo';
    } else {
      if (sidebarBadge) sidebarBadge.className = 'live-sync-indicator offline';
      if (sidebarText) sidebarText.textContent = 'Reconectando nuvem...';
      if (mobileBadge) mobileBadge.className = 'live-sync-indicator offline';
      if (mobileText) mobileText.textContent = 'Offline';
    }
  }

  /* ==========================================================================
     SUPORTE A PWA & INSTALAÇÃO COMO WEBAPP
     ========================================================================== */
  initPwa() {
    if ('serviceWorker' in navigator && (window.location.protocol.startsWith('http') || window.location.hostname === 'localhost')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
          .then((reg) => console.log('OmniStock PWA Service Worker registrado com escopo:', reg.scope))
          .catch((err) => console.warn('Aviso PWA Service Worker:', err));
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPwaPrompt = e;
      const mobBtn = document.getElementById('mobileBtnInstall');
      const sideBtn = document.getElementById('sidebarBtnInstall');
      if (mobBtn) mobBtn.style.display = 'inline-flex';
      if (sideBtn) sideBtn.style.display = 'inline-flex';
      this.refreshIcons();
    });

    window.addEventListener('appinstalled', () => {
      this.deferredPwaPrompt = null;
      const mobBtn = document.getElementById('mobileBtnInstall');
      const sideBtn = document.getElementById('sidebarBtnInstall');
      if (mobBtn) mobBtn.style.display = 'none';
      if (sideBtn) sideBtn.style.display = 'none';
      this.showToast('OmniStock instalado com sucesso!', 'success');
    });
  }

  async promptPwaInstall() {
    if (!this.deferredPwaPrompt) {
      this.showToast('Para instalar no iOS, toque no ícone de Compartilhar e selecione "Adicionar à Tela de Início".', 'info', 5000);
      return;
    }
    this.deferredPwaPrompt.prompt();
    const { outcome } = await this.deferredPwaPrompt.userChoice;
    if (outcome === 'accepted') {
      this.showToast('Iniciando instalação...', 'success');
    }
    this.deferredPwaPrompt = null;
    const mobBtn = document.getElementById('mobileBtnInstall');
    const sideBtn = document.getElementById('sidebarBtnInstall');
    if (mobBtn) mobBtn.style.display = 'none';
    if (sideBtn) sideBtn.style.display = 'none';
  }

  /* ==========================================================================
     GERENCIAMENTO DE TEMA (LIGHT / DARK)
     ========================================================================== */
  applyTheme(theme) {
    const isLight = theme === 'light';
    document.body.classList.toggle('light-theme', isLight);
    window.dataService.setThemePreference(theme);

    const themeIcon = document.getElementById('themeIcon');
    const themeText = document.getElementById('themeText');
    const mobileThemeIcon = document.getElementById('mobileThemeIcon');

    if (themeIcon) themeIcon.setAttribute('data-lucide', isLight ? 'moon' : 'sun');
    if (mobileThemeIcon) mobileThemeIcon.setAttribute('data-lucide', isLight ? 'moon' : 'sun');
    if (themeText) themeText.textContent = isLight ? 'Escuro' : 'Claro';

    this.refreshIcons();
    if (this.currentTab === 'dashboard') {
      this.renderCashflowChart();
    }
  }

  toggleTheme() {
    const current = window.dataService.getThemePreference();
    const next = current === 'dark' ? 'light' : 'dark';
    this.applyTheme(next);
    this.showToast(`Tema ${next === 'dark' ? 'Escuro' : 'Claro'} ativado.`, 'info');
  }

  /* ==========================================================================
     AUTENTICAÇÃO FIREBASE
     ========================================================================== */
  handleAuthStateChange(user) {
    const modal = document.getElementById('authModal');
    const nameEl = document.getElementById('sidebarOpName');
    const roleEl = document.getElementById('sidebarOpRole');
    const avatarEl = document.getElementById('sidebarOpAvatar');
    const mobileNameEl = document.getElementById('mobileOpName');

    if (!user) {
      if (modal) modal.classList.add('active');
      if (nameEl) nameEl.textContent = 'OmniStock';
      if (roleEl) roleEl.textContent = 'Clique para Entrar';
      if (mobileNameEl) mobileNameEl.textContent = 'Clique para Entrar';
      if (avatarEl) avatarEl.textContent = 'OP';
    } else {
      if (modal) modal.classList.remove('active');
      const displayName = user.displayName || user.email.split('@')[0];
      if (nameEl) nameEl.textContent = displayName;
      if (roleEl) roleEl.textContent = user.email;
      if (mobileNameEl) mobileNameEl.textContent = displayName;
      if (avatarEl) {
        avatarEl.textContent = displayName.slice(0, 2).toUpperCase();
      }
      this.showToast(`Conectado como ${displayName}`, 'success');
      this.renderCurrentTab();
    }
  }

  openAuthModalIfLoggedOut() {
    const user = window.dataService.getCurrentUser();
    if (!user) {
      document.getElementById('authModal').classList.add('active');
    }
  }

  switchAuthTab(tab) {
    const btnLogin = document.getElementById('btnTabLogin');
    const btnRegister = document.getElementById('btnTabRegister');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    if (tab === 'login') {
      btnLogin.classList.add('active');
      btnRegister.classList.remove('active');
      loginForm.style.display = 'block';
      registerForm.style.display = 'none';
    } else {
      btnLogin.classList.remove('active');
      btnRegister.classList.add('active');
      loginForm.style.display = 'none';
      registerForm.style.display = 'block';
    }
  }

  async handleEmailLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const pass = document.getElementById('loginPassword').value;
    const btn = document.getElementById('btnLoginSubmit');

    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2"></i> Conectando...';

    const result = await window.dataService.loginWithEmail(email, pass);
    btn.disabled = false;
    btn.innerHTML = '<i data-lucide="log-in"></i> Entrar no Sistema';
    this.refreshIcons();

    if (!result.success) {
      this.showToast(result.message, 'error');
    }
  }

  async handleEmailRegister(e) {
    e.preventDefault();
    const name = document.getElementById('registerName').value;
    const email = document.getElementById('registerEmail').value;
    const pass = document.getElementById('registerPassword').value;
    const btn = document.getElementById('btnRegisterSubmit');

    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2"></i> Criando conta...';

    const result = await window.dataService.registerWithEmail(email, pass, name);
    btn.disabled = false;
    btn.innerHTML = '<i data-lucide="user-plus"></i> Criar Conta & Começar';
    this.refreshIcons();

    if (!result.success) {
      this.showToast(result.message, 'error');
    }
  }

  async handleGoogleLogin() {
    const result = await window.dataService.loginWithGoogle();
    if (!result.success) {
      this.showToast(result.message, 'error');
    }
  }

  async handleGuestLogin() {
    const res = await window.dataService.loginAsGuest();
    if (res.success) {
      document.getElementById('authModal').classList.remove('active');
      this.handleAuthStateChange(res.user);
      this.showToast('Entrou no Modo Convidado Local!', 'success');
    }
  }

  async logout() {
    if (confirm('Deseja realmente encerrar a sessão?')) {
      await window.dataService.logout();
      this.showToast('Sessão encerrada.', 'info');
      document.getElementById('authModal').classList.add('active');
    }
  }

  /* ==========================================================================
     NAVEGAÇÃO POR ABAS
     ========================================================================== */
  switchTab(tabId) {
    if (navigator.vibrate) navigator.vibrate(15);
    this.currentTab = tabId;

    document.querySelectorAll('.sidebar .nav-link').forEach(link => {
      link.classList.toggle('active', link.getAttribute('data-tab') === tabId);
    });

    document.querySelectorAll('.mobile-bottom-nav .mobile-nav-item').forEach(link => {
      link.classList.toggle('active', link.getAttribute('data-tab') === tabId);
    });

    document.querySelectorAll('.view-section').forEach(sec => {
      sec.classList.toggle('active', sec.id === `view-${tabId}`);
    });

    // Visibilidade contextual da barra flutuante mobile de checkout no PDV
    const floatBar = document.getElementById('posMobileFloatingBar');
    if (floatBar) {
      floatBar.style.display = (tabId === 'pos' && this.posCart.length > 0) ? 'flex' : 'none';
    }

    this.renderCurrentTab();
    this.refreshIcons();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  scrollToPosCheckout() {
    if (navigator.vibrate) navigator.vibrate(20);
    const target = document.getElementById('btnConfirmMovement') || document.getElementById('posSummaryTotal');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  renderCurrentTab() {
    switch (this.currentTab) {
      case 'dashboard': this.renderDashboard(); break;
      case 'pos': this.renderPos(); break;
      case 'products': this.renderProducts(); break;
      case 'history': this.renderHistory(); break;
    }
  }

  /* ==========================================================================
     FEEDBACK SONORO & HÁPTICO (BEEP + VIBRAÇÃO)
     ========================================================================== */
  playScanFeedback() {
    if (navigator.vibrate) {
      navigator.vibrate(100);
    }

    try {
      if (!this.audioCtx) {
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1900, this.audioCtx.currentTime + 0.08);

      gain.gain.setValueAtTime(0.3, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.1);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.1);
    } catch (e) {
      console.warn('Erro ao reproduzir beep:', e);
    }
  }

  /* ==========================================================================
     SCANNER DE CÓDIGO DE BARRAS & QR CODE (HTML5-QRCODE)
     ========================================================================== */
  openScannerForPos() {
    this.scannerTarget = 'pos';
    document.getElementById('scannerModalTitle').textContent = `Escanear Código (${this.posMode})`;
    document.getElementById('scannerModeToggleWrap').style.display = 'flex';
    this.openScannerModal();
  }

  openScannerForSku() {
    this.scannerTarget = 'sku';
    document.getElementById('scannerModalTitle').textContent = 'Escanear Código de Fábrica';
    document.getElementById('scannerModeToggleWrap').style.display = 'none';
    this.isContinuousScan = false;
    this.openScannerModal();
  }

  setScannerContinuous(isContinuous) {
    this.isContinuousScan = isContinuous;
    document.getElementById('btnScanContinuous').classList.toggle('active', isContinuous);
    document.getElementById('btnScanSingle').classList.toggle('active', !isContinuous);
  }

  async openScannerModal() {
    const modal = document.getElementById('scannerModal');
    if (!modal) return;
    modal.classList.add('active');

    try {
      if (!window.Html5Qrcode) {
        throw new Error('Biblioteca Html5Qrcode não carregada.');
      }

      if (!this.html5QrCode) {
        this.html5QrCode = new Html5Qrcode('scannerReader');
      }

      this.availableCameras = await Html5Qrcode.getCameras();
      if (!this.availableCameras || this.availableCameras.length === 0) {
        throw new Error('Nenhuma câmera encontrada no dispositivo.');
      }

      const config = {
        fps: 15,
        qrbox: { width: 250, height: 170 },
        aspectRatio: 1.333333
      };

      await this.html5QrCode.start(
        { facingMode: 'environment' },
        config,
        (decodedText) => this.onCodeScanned(decodedText),
        () => {}
      );

      this.isScannerRunning = true;
      document.getElementById('scannerStatusText').textContent = 'Câmera ativa. Aponte para o código de barras ou QR Code.';
      document.getElementById('scannerStatusText').style.color = 'var(--text-muted)';
      setTimeout(() => this.checkTorchSupport(), 400);
    } catch (err) {
      console.error('Erro ao iniciar scanner:', err);
      document.getElementById('scannerStatusText').textContent = 'Permissão de câmera negada ou indisponível.';
      document.getElementById('scannerStatusText').style.color = 'var(--danger)';
      this.showToast('Erro ao acessar câmera: ' + err.message, 'error');
    }
  }

  async checkTorchSupport() {
    const btnTorch = document.getElementById('btnToggleTorch');
    if (!btnTorch) return;
    btnTorch.style.display = 'none';
    this.isTorchOn = false;

    try {
      const videoEl = document.querySelector('#scannerReader video');
      if (videoEl && videoEl.srcObject) {
        const track = videoEl.srcObject.getVideoTracks()[0];
        const capabilities = track.getCapabilities ? track.getCapabilities() : {};
        if (capabilities.torch) {
          btnTorch.style.display = 'inline-flex';
          this.refreshIcons();
        }
      }
    } catch (e) {
      console.warn('Lanterna não disponível neste dispositivo:', e);
    }
  }

  async toggleScannerTorch() {
    try {
      const videoEl = document.querySelector('#scannerReader video');
      if (videoEl && videoEl.srcObject) {
        const track = videoEl.srcObject.getVideoTracks()[0];
        this.isTorchOn = !this.isTorchOn;
        await track.applyConstraints({
          advanced: [{ torch: this.isTorchOn }]
        });
        const btnTorch = document.getElementById('btnToggleTorch');
        if (btnTorch) {
          btnTorch.classList.toggle('active', this.isTorchOn);
          this.showToast(this.isTorchOn ? 'Lanterna ativada' : 'Lanterna desativada', 'info', 1500);
        }
      }
    } catch (e) {
      this.showToast('Não foi possível acionar a lanterna.', 'warning');
    }
  }

  async stopScanner() {
    if (this.html5QrCode && this.isScannerRunning) {
      try {
        await this.html5QrCode.stop();
      } catch (e) {
        console.warn('Erro ao parar scanner:', e);
      }
      this.isScannerRunning = false;
    }
    this.isTorchOn = false;
    const btnTorch = document.getElementById('btnToggleTorch');
    if (btnTorch) btnTorch.style.display = 'none';
    const modal = document.getElementById('scannerModal');
    if (modal) modal.classList.remove('active');
  }

  async switchScannerCamera() {
    if (!this.html5QrCode || this.availableCameras.length <= 1) {
      this.showToast('Apenas uma câmera detectada.', 'info');
      return;
    }

    await this.html5QrCode.stop();
    this.currentCameraIndex = (this.currentCameraIndex + 1) % this.availableCameras.length;
    const nextCamera = this.availableCameras[this.currentCameraIndex];

    await this.html5QrCode.start(
      nextCamera.id,
      { fps: 15, qrbox: { width: 250, height: 170 } },
      (decodedText) => this.onCodeScanned(decodedText),
      () => {}
    );
    this.showToast(`Câmera: ${nextCamera.label || 'Câmera ' + (this.currentCameraIndex + 1)}`, 'info');
  }

  async onCodeScanned(decodedText) {
    const now = Date.now();
    if (this.lastScannedCode === decodedText && (now - this.lastScanTime) < 1000) {
      return;
    }

    this.lastScannedCode = decodedText;
    this.lastScanTime = now;
    this.playScanFeedback();

    if (this.scannerTarget === 'sku') {
      const skuInput = document.getElementById('prodFormSku');
      if (skuInput) skuInput.value = decodedText.trim();
      this.showToast(`Código escaneado: ${decodedText}`, 'success');
      this.stopScanner();
      return;
    }

    // Modo PDV
    const product = await window.dataService.getProductBySku(decodedText);

    if (product) {
      this.addItemToPosCart(product);
      this.showToast(`+1 ${product.name} adicionado (${this.posMode})!`, 'success');

      if (!this.isContinuousScan) {
        this.stopScanner();
      } else {
        document.getElementById('scannerStatusText').textContent = `Bipado: ${product.name} (${product.sku})`;
        document.getElementById('scannerStatusText').style.color = 'var(--success)';
      }
    } else {
      if (!this.isContinuousScan) this.stopScanner();

      const wantRegister = confirm(`Código "${decodedText}" não cadastrado no estoque.\n\nDeseja cadastrar um novo produto com este código agora?`);
      if (wantRegister) {
        this.stopScanner();
        this.openProductModal(null, decodedText);
      }
    }
  }

  /* ==========================================================================
     GERAÇÃO & IMPRESSÃO DE ETIQUETAS
     ========================================================================== */
  async openLabelModal(productId) {
    const product = await window.dataService.getProductById(productId);
    if (!product) return;

    this.renderLabelData(product);
    const modal = document.getElementById('labelModal');
    if (modal) modal.classList.add('active');
  }

  openLabelModalFromProductForm() {
    const id = document.getElementById('prodFormId')?.value;
    if (id) {
      this.openLabelModal(id);
    } else {
      this.showToast('Salve o produto primeiro para gerar a etiqueta.', 'info');
    }
  }

  renderLabelData(product) {
    document.getElementById('lblProductName').textContent = product.name;
    document.getElementById('lblProductPrice').textContent = this.formatCurrency(product.salePrice);

    const qrContainer = document.getElementById('lblQrContainer');
    qrContainer.innerHTML = '';
    try {
      new QRCode(qrContainer, {
        text: product.sku,
        width: 90,
        height: 90,
        colorDark: '#000000',
        colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M
      });
    } catch (e) {
      console.warn('Erro ao gerar QRCode:', e);
      qrContainer.innerHTML = '<span style="font-size:10px;">QR Error</span>';
    }

    try {
      JsBarcode('#lblBarcodeSvg', product.sku, {
        format: 'CODE128',
        lineColor: '#000000',
        width: 1.8,
        height: 48,
        displayValue: true,
        fontSize: 12,
        margin: 4,
        background: 'transparent'
      });
    } catch (e) {
      try {
        JsBarcode('#lblBarcodeSvg', product.sku, { format: 'pharmacode' });
      } catch (err2) {
        document.getElementById('lblBarcodeSvg').innerHTML = '';
      }
    }
  }

  closeLabelModal() {
    const modal = document.getElementById('labelModal');
    if (modal) modal.classList.remove('active');
  }

  /* ==========================================================================
     ABA 1: DASHBOARD GERENCIAL
     ========================================================================== */
  async renderDashboard() {
    const period = document.getElementById('dashPeriodSelect')?.value || '7days';
    const now = new Date();
    let startDate = null;

    if (period === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (period === '7days') {
      startDate = new Date(now.getTime() - 7 * 86400000);
    } else if (period === 'month') {
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }

    const movements = await window.dataService.getMovements({
      startDate: startDate ? startDate.toISOString() : null
    });

    const activeMovs = movements.filter(m => m.status === 'Concluída');

    let totalSaidas = 0;
    let countSaidas = 0;
    let totalEntradas = 0;
    let countEntradas = 0;
    const productSalesMap = new Map();

    activeMovs.forEach(m => {
      if (m.type === 'SAIDA') {
        totalSaidas += m.total;
        countSaidas++;

        if (Array.isArray(m.items)) {
          m.items.forEach(item => {
            const current = productSalesMap.get(item.productId) || {
              name: item.name,
              sku: item.sku,
              quantity: 0,
              revenue: 0
            };
            current.quantity += Number(item.quantity);
            current.revenue += Number(item.subtotal);
            productSalesMap.set(item.productId, current);
          });
        }
      } else if (m.type === 'ENTRADA') {
        totalEntradas += m.total;
        countEntradas++;
      }
    });

    const saldoLiquido = totalSaidas - totalEntradas;
    const ticketMedio = countSaidas > 0 ? totalSaidas / countSaidas : 0;

    document.getElementById('kpiSaidasValor').textContent = this.formatCurrency(totalSaidas);
    document.getElementById('kpiSaidasQtd').textContent = `${countSaidas} operação(ões)`;
    document.getElementById('kpiEntradasValor').textContent = this.formatCurrency(totalEntradas);
    document.getElementById('kpiEntradasQtd').textContent = `${countEntradas} operação(ões)`;

    const elSaldo = document.getElementById('kpiSaldoValor');
    elSaldo.textContent = this.formatCurrency(saldoLiquido);
    elSaldo.style.color = saldoLiquido >= 0 ? 'var(--mode-saida)' : 'var(--danger)';

    document.getElementById('kpiTicketValor').textContent = this.formatCurrency(ticketMedio);

    await this.renderLowStockPanel();
    this.renderTopProducts(productSalesMap);
    await this.renderCashflowChart();
  }

  async renderLowStockPanel() {
    const container = document.getElementById('lowStockListContainer');
    const badgeCount = document.getElementById('lowStockBadgeCount');
    if (!container) return;

    const products = await window.dataService.getProducts();
    const lowStockItems = products.filter(p => Number(p.quantity || 0) <= Number(p.minStock || 0));

    if (badgeCount) {
      badgeCount.textContent = `${lowStockItems.length} item(ns)`;
      badgeCount.className = lowStockItems.length > 0 ? 'badge badge-warning' : 'badge badge-success';
    }

    if (products.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 24px 10px;">
          <p style="margin-bottom: 12px;">Nenhum produto cadastrado no momento.</p>
          <button class="btn btn-primary btn-sm" onclick="app.openProductModal()">
            <i data-lucide="plus"></i> Cadastrar Meu Primeiro Produto
          </button>
        </div>
      `;
      this.refreshIcons();
      return;
    }

    if (lowStockItems.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; color: var(--text-muted); padding: 30px 10px;">
          <i data-lucide="check-circle" style="width: 36px; height: 36px; color: var(--success); margin-bottom: 6px;"></i>
          <p style="font-size: 0.88rem;">Todos os produtos com níveis normais de estoque.</p>
        </div>
      `;
      this.refreshIcons();
      return;
    }

    container.innerHTML = lowStockItems.map(prod => `
      <div class="low-stock-item">
        <div class="low-stock-item-info">
          <h4>${this.escapeHtml(prod.name)}</h4>
          <span>SKU: ${prod.sku} | Atual: <strong style="color: ${(prod.quantity || 0) === 0 ? 'var(--danger)' : 'var(--warning)'};">${prod.quantity || 0} ${prod.unit}</strong> (Mín: ${prod.minStock})</span>
        </div>
        <button class="btn btn-warning btn-sm" onclick="app.quickReplenishProduct('${prod.id}')" title="Repor produto">
          <i data-lucide="plus"></i> Repor
        </button>
      </div>
    `).join('');

    this.refreshIcons();
  }

  renderTopProducts(productSalesMap) {
    const container = document.getElementById('topProductsContainer');
    if (!container) return;

    const sorted = Array.from(productSalesMap.values()).sort((a, b) => b.quantity - a.quantity).slice(0, 5);

    if (sorted.length === 0) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 24px 10px;">
          <p>Nenhuma venda registrada no período selecionado.</p>
          <button class="btn btn-secondary btn-sm" onclick="app.switchTab('pos')">
            <i data-lucide="arrow-left-right"></i> Ir para o Terminal de Vendas
          </button>
        </div>
      `;
      this.refreshIcons();
      return;
    }

    container.innerHTML = sorted.map((item, idx) => `
      <div class="top-prod-card">
        <div style="display: flex; align-items: center; gap: 14px;">
          <div style="width: 32px; height: 32px; border-radius: 50%; background: rgba(56, 189, 248, 0.15); color: var(--primary); display: flex; align-items: center; justify-content: center; font-weight: 700;">
            #${idx + 1}
          </div>
          <div>
            <h4 style="font-size: 0.92rem; font-weight: 600;">${this.escapeHtml(item.name)}</h4>
            <span style="font-size: 0.75rem; color: var(--text-muted);">SKU: ${item.sku}</span>
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-weight: 700; color: var(--text-primary);">${item.quantity} un vendidas</div>
          <span style="font-size: 0.78rem; color: var(--success);">${this.formatCurrency(item.revenue)}</span>
        </div>
      </div>
    `).join('');
  }

  async renderCashflowChart() {
    const canvas = document.getElementById('cashflowChart');
    if (!canvas) return;

    const labels = [];
    const datesMap = {};
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' });
      labels.push(label);
      datesMap[key] = { saidas: 0, entradas: 0 };
    }

    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000);
    const movements = await window.dataService.getMovements({
      startDate: sevenDaysAgo.toISOString()
    });

    movements.filter(m => m.status === 'Concluída').forEach(m => {
      const key = m.date.slice(0, 10);
      if (datesMap[key]) {
        if (m.type === 'SAIDA') datesMap[key].saidas += m.total;
        if (m.type === 'ENTRADA') datesMap[key].entradas += m.total;
      }
    });

    const dataSaidas = Object.values(datesMap).map(d => d.saidas);
    const dataEntradas = Object.values(datesMap).map(d => d.entradas);

    if (this.cashflowChartInstance) {
      this.cashflowChartInstance.destroy();
    }

    const isLight = document.body.classList.contains('light-theme');
    const gridColor = isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
    const textColor = isLight ? '#475569' : '#94a3b8';

    this.cashflowChartInstance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Saídas (Vendas)',
            data: dataSaidas,
            backgroundColor: 'rgba(16, 185, 129, 0.75)',
            borderColor: '#10b981',
            borderRadius: 6,
            borderWidth: 1.5
          },
          {
            label: 'Entradas (Compras)',
            data: dataEntradas,
            backgroundColor: 'rgba(245, 158, 11, 0.75)',
            borderColor: '#f59e0b',
            borderRadius: 6,
            borderWidth: 1.5
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: {
              color: textColor,
              font: { family: 'inherit', size: window.innerWidth < 480 ? 10 : 12 },
              boxWidth: window.innerWidth < 480 ? 10 : 16,
              padding: window.innerWidth < 480 ? 6 : 12
            }
          },
          tooltip: {
            callbacks: {
              label: (context) => ` ${context.dataset.label}: ${this.formatCurrency(context.parsed.y)}`
            }
          }
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { size: window.innerWidth < 480 ? 9 : 11 }
            }
          },
          y: {
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { size: window.innerWidth < 480 ? 9 : 11 },
              callback: (val) => 'R$ ' + val
            }
          }
        }
      }
    });
  }

  async quickReplenishProduct(productId) {
    const prod = await window.dataService.getProductById(productId);
    if (!prod) return;

    this.switchTab('pos');
    this.setPosMode('ENTRADA');
    this.addItemToPosCart(prod);
    this.showToast(`Produto "${prod.name}" adicionado à Entrada para reposição.`, 'info');
  }

  /* ==========================================================================
     ABA 2: TERMINAL DE ENTRADA E SAÍDA (PDV)
     ========================================================================== */
  renderPos() {
    this.updatePosTotals();
    const searchInput = document.getElementById('posProductSearch');
    if (searchInput) {
      setTimeout(() => searchInput.focus(), 100);
    }
  }

  setPosMode(mode) {
    this.posMode = mode;
    const btnSaida = document.getElementById('btnModeSaida');
    const btnEntrada = document.getElementById('btnModeEntrada');
    const saidaFields = document.getElementById('posSaidaFields');
    const entradaFields = document.getElementById('posEntradaFields');
    const btnConfirm = document.getElementById('btnConfirmMovement');

    if (mode === 'SAIDA') {
      btnSaida.className = 'pos-mode-btn active-saida';
      btnEntrada.className = 'pos-mode-btn';
      if (saidaFields) saidaFields.style.display = 'block';
      if (entradaFields) entradaFields.style.display = 'none';
      if (btnConfirm) {
        btnConfirm.className = 'btn btn-success';
        btnConfirm.innerHTML = '<i data-lucide="check-circle-2"></i> Confirmar Saída';
      }
    } else {
      btnSaida.className = 'pos-mode-btn';
      btnEntrada.className = 'pos-mode-btn active-entrada';
      if (saidaFields) saidaFields.style.display = 'none';
      if (entradaFields) entradaFields.style.display = 'block';
      if (btnConfirm) {
        btnConfirm.className = 'btn btn-warning';
        btnConfirm.innerHTML = '<i data-lucide="check-circle-2"></i> Confirmar Entrada';
      }
    }

    this.posCart.forEach(item => {
      item.unitPrice = mode === 'SAIDA' ? item.salePrice : item.costPrice;
      item.subtotal = item.quantity * item.unitPrice;
    });

    this.renderPosCart();
    this.refreshIcons();
  }

  async handlePosSearchInput(query) {
    const resultsContainer = document.getElementById('posSearchResults');
    if (!resultsContainer) return;

    const term = query.trim().toLowerCase();
    if (term.length === 0) {
      resultsContainer.classList.remove('active');
      resultsContainer.innerHTML = '';
      return;
    }

    const products = await window.dataService.getProducts();
    const matches = products.filter(p =>
      (p.name && p.name.toLowerCase().includes(term)) ||
      (p.sku && p.sku.toLowerCase().includes(term))
    ).slice(0, 8);

    if (matches.length === 0) {
      resultsContainer.innerHTML = `
        <div style="padding: 12px 16px; color: var(--text-muted); font-size: 0.88rem;">
          Nenhum produto encontrado para "${this.escapeHtml(query)}".
        </div>
      `;
      resultsContainer.classList.add('active');
      return;
    }

    resultsContainer.innerHTML = matches.map(p => `
      <div class="pos-search-item" onclick="app.selectProductFromSearch('${p.id}')">
        <div>
          <div style="font-weight: 600; font-size: 0.9rem;">${this.escapeHtml(p.name)}</div>
          <div style="font-size: 0.75rem; color: var(--text-muted);">
            SKU: ${p.sku} | Estoque: <strong style="color: ${(p.quantity || 0) <= (p.minStock || 0) ? 'var(--warning)' : 'var(--text-primary)'};">${p.quantity || 0} ${p.unit}</strong>
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-weight: 700; color: ${this.posMode === 'SAIDA' ? 'var(--mode-saida)' : 'var(--mode-entrada)'};">
            ${this.formatCurrency(this.posMode === 'SAIDA' ? p.salePrice : p.costPrice)}
          </div>
          <span style="font-size: 0.72rem; color: var(--text-muted);">${this.posMode === 'SAIDA' ? 'Venda' : 'Custo'}</span>
        </div>
      </div>
    `).join('');

    resultsContainer.classList.add('active');
  }

  async handlePosSearchKeydown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      const input = event.target;
      const term = input.value.trim();
      if (!term) return;

      const products = await window.dataService.getProducts();
      const matchSku = products.find(p => p.sku && p.sku.toLowerCase() === term.toLowerCase());
      if (matchSku) {
        this.addItemToPosCart(matchSku);
        input.value = '';
        this.hidePosSearchResults();
        return;
      }

      const matches = products.filter(p => p.name && p.name.toLowerCase().includes(term.toLowerCase()));
      if (matches.length === 1) {
        this.addItemToPosCart(matches[0]);
        input.value = '';
        this.hidePosSearchResults();
      }
    } else if (event.key === 'Escape') {
      this.hidePosSearchResults();
    }
  }

  hidePosSearchResults() {
    const resultsContainer = document.getElementById('posSearchResults');
    if (resultsContainer) {
      resultsContainer.classList.remove('active');
      resultsContainer.innerHTML = '';
    }
  }

  async selectProductFromSearch(productId) {
    const prod = await window.dataService.getProductById(productId);
    if (prod) {
      this.addItemToPosCart(prod);
      const searchInput = document.getElementById('posProductSearch');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      this.hidePosSearchResults();
    }
  }

  addItemToPosCart(product) {
    if (navigator.vibrate) navigator.vibrate(25);
    const existingIndex = this.posCart.findIndex(item => item.productId === product.id);

    if (existingIndex > -1) {
      this.posCart[existingIndex].quantity += 1;
      this.posCart[existingIndex].subtotal = this.posCart[existingIndex].quantity * this.posCart[existingIndex].unitPrice;
    } else {
      const unitPrice = this.posMode === 'SAIDA' ? Number(product.salePrice || 0) : Number(product.costPrice || 0);
      this.posCart.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        unit: product.unit || 'un',
        salePrice: Number(product.salePrice || 0),
        costPrice: Number(product.costPrice || 0),
        currentStock: Number(product.quantity || 0),
        quantity: 1,
        unitPrice: unitPrice,
        subtotal: unitPrice
      });
    }

    this.renderPosCart();
  }

  updateCartItemQty(index, newQty) {
    const val = Number(newQty);
    if (val <= 0) {
      this.removeCartItem(index);
      return;
    }
    this.posCart[index].quantity = val;
    this.posCart[index].subtotal = val * this.posCart[index].unitPrice;
    this.renderPosCart();
  }

  updateCartItemUnitPrice(index, newPrice) {
    const val = Number(newPrice);
    if (val < 0) return;
    this.posCart[index].unitPrice = val;
    this.posCart[index].subtotal = this.posCart[index].quantity * val;
    this.renderPosCart();
  }

  removeCartItem(index) {
    this.posCart.splice(index, 1);
    this.renderPosCart();
  }

  clearPosCart() {
    this.posCart = [];
    const discountInput = document.getElementById('posDiscount');
    const customerInput = document.getElementById('posCustomer');
    const supplierInput = document.getElementById('posSupplier');
    const invoiceInput = document.getElementById('posInvoice');

    if (discountInput) discountInput.value = '0.00';
    if (customerInput) customerInput.value = '';
    if (supplierInput) supplierInput.value = '';
    if (invoiceInput) invoiceInput.value = '';

    this.renderPosCart();
  }

  renderPosCart() {
    const container = document.getElementById('posCartItemsList');
    const badge = document.getElementById('posItemsCountBadge');
    if (!container) return;

    const totalItems = this.posCart.reduce((acc, i) => acc + i.quantity, 0);
    if (badge) badge.textContent = `${totalItems} unidade(s)`;

    if (this.posCart.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; color: var(--text-muted); padding: 40px 10px;">
          <i data-lucide="shopping-bag" style="width: 40px; height: 40px; opacity: 0.4; margin-bottom: 8px;"></i>
          <p>Nenhum item adicionado ainda.</p>
          <span style="font-size: 0.8rem;">Busque pelo nome/SKU ou clique em "Escanear Código" para bipar com a câmera.</span>
        </div>
      `;
      this.refreshIcons();
      this.updatePosTotals();
      return;
    }

    container.innerHTML = this.posCart.map((item, idx) => {
      const isOverStock = this.posMode === 'SAIDA' && item.quantity > item.currentStock;

      return `
        <div class="cart-item-card ${isOverStock ? 'has-error' : ''}">
          <div class="cart-item-header-row">
            <div class="cart-item-details">
              <h4>${this.escapeHtml(item.name)}</h4>
              <div class="cart-item-meta">
                <span>SKU: ${item.sku}</span>
                <span>Disp: <strong style="color: ${item.currentStock < item.quantity && this.posMode === 'SAIDA' ? 'var(--danger)' : 'var(--text-secondary)'};">${item.currentStock} ${item.unit}</strong></span>
              </div>
              ${isOverStock ? '<div style="color: var(--danger); font-size: 0.72rem; font-weight: 700; margin-top: 3px;">Quantidade maior que o estoque!</div>' : ''}
            </div>

            <button type="button" class="btn-remove-item" onclick="app.removeCartItem(${idx})" title="Remover item">
              <i data-lucide="x" style="width: 20px; height: 20px;"></i>
            </button>
          </div>

          <div class="cart-item-controls-row">
            <div class="cart-item-qty-control">
              <button type="button" class="qty-btn" onclick="app.updateCartItemQty(${idx}, ${item.quantity - 1})">-</button>
              <input type="number" min="1" class="qty-input" value="${item.quantity}" onchange="app.updateCartItemQty(${idx}, this.value)">
              <button type="button" class="qty-btn" onclick="app.updateCartItemQty(${idx}, ${item.quantity + 1})">+</button>
            </div>

            <div class="cart-item-price-col">
              <div class="cart-item-subtotal">${this.formatCurrency(item.subtotal)}</div>
              <div class="cart-item-unit-row">
                Unit: R$ <input type="number" step="0.01" min="0" class="cart-item-unitprice-input" value="${item.unitPrice.toFixed(2)}" onchange="app.updateCartItemUnitPrice(${idx}, this.value)">
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    this.refreshIcons();
    this.updatePosTotals();
  }

  updatePosTotals() {
    const subtotal = this.posCart.reduce((acc, i) => acc + i.subtotal, 0);
    const discountInput = document.getElementById('posDiscount');
    const discount = this.posMode === 'SAIDA' && discountInput ? Number(discountInput.value) || 0 : 0;
    const total = Math.max(0, subtotal - discount);

    document.getElementById('posSummarySubtotal').textContent = this.formatCurrency(subtotal);
    document.getElementById('posSummaryDiscount').textContent = `- ${this.formatCurrency(discount)}`;
    document.getElementById('posSummaryDiscountRow').style.display = this.posMode === 'SAIDA' ? 'flex' : 'none';
    document.getElementById('posSummaryTotal').textContent = this.formatCurrency(total);

    // Atualiza barra flutuante mobile de checkout
    const floatBar = document.getElementById('posMobileFloatingBar');
    const floatCount = document.getElementById('posMobileFloatingCount');
    const floatTotal = document.getElementById('posMobileFloatingTotal');
    const totalQty = this.posCart.reduce((acc, i) => acc + i.quantity, 0);

    if (floatBar && floatCount && floatTotal) {
      if (this.currentTab === 'pos' && this.posCart.length > 0) {
        floatCount.textContent = `${totalQty} item${totalQty !== 1 ? 's' : ''}`;
        floatTotal.textContent = this.formatCurrency(total);
        floatBar.style.display = 'flex';
      } else {
        floatBar.style.display = 'none';
      }
    }
  }

  async finishPosMovement() {
    const user = window.dataService.getCurrentUser();
    if (!user) {
      this.showToast('Você precisa estar autenticado para registrar operações.', 'error');
      document.getElementById('authModal').classList.add('active');
      return;
    }

    if (this.posCart.length === 0) {
      this.showToast('Adicione pelo menos um produto ao carrinho.', 'warning');
      return;
    }

    if (this.posMode === 'SAIDA') {
      const overStockItem = this.posCart.find(i => i.quantity > i.currentStock);
      if (overStockItem) {
        this.showToast(`Estoque insuficiente para "${overStockItem.name}". Quantidade em estoque: ${overStockItem.currentStock} ${overStockItem.unit}.`, 'error');
        return;
      }
    }

    const subtotal = this.posCart.reduce((acc, i) => acc + i.subtotal, 0);
    const discount = this.posMode === 'SAIDA' ? Number(document.getElementById('posDiscount')?.value) || 0 : 0;
    const total = Math.max(0, subtotal - discount);

    const movementData = {
      type: this.posMode,
      subtype: this.posMode === 'SAIDA'
        ? (document.getElementById('posSaidaSubtype')?.value || 'Venda Balcão')
        : (document.getElementById('posEntradaSubtype')?.value || 'Compra de Fornecedor'),
      items: this.posCart.map(i => ({
        productId: i.productId,
        sku: i.sku,
        name: i.name,
        unit: i.unit,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        subtotal: i.subtotal
      })),
      discount: discount,
      total: total,
      paymentMethod: this.posMode === 'SAIDA'
        ? (document.getElementById('posPaymentMethod')?.value || 'Dinheiro')
        : 'Compra / Fornecedor',
      customer: this.posMode === 'SAIDA' ? (document.getElementById('posCustomer')?.value.trim() || '') : '',
      supplier: this.posMode === 'ENTRADA' ? (document.getElementById('posSupplier')?.value.trim() || '') : '',
      invoiceNumber: this.posMode === 'ENTRADA' ? (document.getElementById('posInvoice')?.value.trim() || '') : '',
      updateCostPrice: this.posMode === 'ENTRADA' ? !!document.getElementById('posUpdateCostCheckbox')?.checked : false,
      notes: ''
    };

    try {
      const createdMov = await window.dataService.createMovement(movementData, user);
      if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
      this.showToast(`${this.posMode === 'SAIDA' ? 'Saída' : 'Entrada'} confirmada e sincronizada ao vivo!`, 'success');
      this.showReceiptModal(createdMov);
      this.clearPosCart();
    } catch (err) {
      if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
      this.showToast(err.message, 'error');
    }
  }

  showReceiptModal(mov) {
    const modal = document.getElementById('receiptModal');
    if (!modal) return;

    document.getElementById('recMovId').textContent = `ID: ${mov.id}`;
    document.getElementById('recStoreDate').textContent = new Date(mov.date).toLocaleString('pt-BR');
    document.getElementById('recTypeSubtype').textContent = `${mov.type} - ${mov.subtype.toUpperCase()}`;
    document.getElementById('recOperator').textContent = mov.operatorName;

    const custRow = document.getElementById('recCustomerRow');
    const suppRow = document.getElementById('recSupplierRow');
    const invRow = document.getElementById('recInvoiceRow');

    if (mov.customer) {
      custRow.style.display = 'block';
      document.getElementById('recCustomer').textContent = mov.customer;
    } else {
      custRow.style.display = 'none';
    }

    if (mov.supplier) {
      suppRow.style.display = 'block';
      document.getElementById('recSupplier').textContent = mov.supplier;
    } else {
      suppRow.style.display = 'none';
    }

    if (mov.invoiceNumber) {
      invRow.style.display = 'block';
      document.getElementById('recInvoice').textContent = mov.invoiceNumber;
    } else {
      invRow.style.display = 'none';
    }

    const itemsContainer = document.getElementById('recItemsList');
    itemsContainer.innerHTML = mov.items.map(i => `
      <div class="receipt-item-row" style="font-size: 11px;">
        <span>${this.escapeHtml(i.name)} (${i.quantity} ${i.unit} x ${this.formatCurrency(i.unitPrice)})</span>
        <span>${this.formatCurrency(i.subtotal)}</span>
      </div>
    `).join('');

    const discountRow = document.getElementById('recDiscountRow');
    if (mov.discount > 0) {
      discountRow.style.display = 'flex';
      document.getElementById('recDiscount').textContent = `- ${this.formatCurrency(mov.discount)}`;
    } else {
      discountRow.style.display = 'none';
    }

    document.getElementById('recTotal').textContent = this.formatCurrency(mov.total);
    document.getElementById('recPayment').textContent = mov.paymentMethod;

    modal.classList.add('active');
  }

  closeReceiptModal() {
    const modal = document.getElementById('receiptModal');
    if (modal) modal.classList.remove('active');
  }

  /* ==========================================================================
     ABA 3: PRODUTOS & GESTÃO DE ESTOQUE
     ========================================================================== */
  async renderProducts() {
    const products = await window.dataService.getProducts();

    const totalItems = products.length;
    const totalUnits = products.reduce((acc, p) => acc + Number(p.quantity || 0), 0);
    const totalCost = products.reduce((acc, p) => acc + (Number(p.quantity || 0) * Number(p.costPrice || 0)), 0);

    document.getElementById('statTotalProducts').textContent = totalItems;
    document.getElementById('statTotalUnits').textContent = totalUnits;
    document.getElementById('statTotalInventoryCost').textContent = this.formatCurrency(totalCost);

    this.populateCategoryFilter(products);
    this.filterProductsList();
  }

  populateCategoryFilter(products) {
    const filterSelect = document.getElementById('productCategoryFilter');
    const datalist = document.getElementById('categoryDatalist');
    if (!filterSelect) return;

    const categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))).sort();
    const currentVal = filterSelect.value;

    filterSelect.innerHTML = '<option value="all">Todas Categorias</option>';
    if (datalist) datalist.innerHTML = '';

    categories.forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      filterSelect.appendChild(opt);

      if (datalist) {
        const dOpt = document.createElement('option');
        dOpt.value = cat;
        datalist.appendChild(dOpt);
      }
    });

    if (categories.includes(currentVal)) {
      filterSelect.value = currentVal;
    }
  }

  setProductFilterChip(filterType) {
    this.productFilterChip = filterType;
    document.querySelectorAll('.filter-chip').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-filter') === filterType);
    });
    this.filterProductsList();
  }

  async filterProductsList() {
    const searchVal = document.getElementById('productsSearchInput')?.value.trim().toLowerCase() || '';
    const catVal = document.getElementById('productCategoryFilter')?.value || 'all';

    const products = await window.dataService.getProducts();

    const filtered = products.filter(p => {
      if (searchVal) {
        const matchName = p.name && p.name.toLowerCase().includes(searchVal);
        const matchSku = p.sku && p.sku.toLowerCase().includes(searchVal);
        const matchCat = p.category && p.category.toLowerCase().includes(searchVal);
        if (!matchName && !matchSku && !matchCat) return false;
      }

      if (catVal !== 'all' && p.category !== catVal) {
        return false;
      }

      if (this.productFilterChip === 'low') {
        return Number(p.quantity || 0) <= Number(p.minStock || 0) && Number(p.quantity || 0) > 0;
      } else if (this.productFilterChip === 'zero') {
        return Number(p.quantity || 0) === 0;
      }

      return true;
    });

    this.renderProductsTable(filtered, products.length === 0);
    this.renderProductsCardsMobile(filtered, products.length === 0);
  }

  renderProductsTable(products, isTotallyEmpty) {
    const tbody = document.getElementById('productsTableBody');
    if (!tbody) return;

    if (isTotallyEmpty) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; padding: 48px 24px;">
            <div class="empty-state">
              <div class="empty-state-icon"><i data-lucide="package-plus"></i></div>
              <h3>Seu estoque está vazio</h3>
              <p>Cadastre seu primeiro produto para começar a controlar o estoque, emitir etiquetas e registrar vendas.</p>
              <button class="btn btn-primary" onclick="app.openProductModal()">
                <i data-lucide="plus-circle"></i> Cadastrar Meu Primeiro Produto
              </button>
            </div>
          </td>
        </tr>
      `;
      this.refreshIcons();
      return;
    }

    if (products.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 36px;">
            Nenhum produto encontrado com os filtros aplicados.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = products.map(prod => {
      const margin = prod.salePrice > 0 ? (((prod.salePrice - prod.costPrice) / prod.salePrice) * 100).toFixed(1) : '0.0';
      const statusBadge = this.getProductStatusBadge(prod.quantity, prod.minStock);

      return `
        <tr>
          <td><code style="font-weight: 700; color: var(--primary);">${this.escapeHtml(prod.sku)}</code></td>
          <td style="font-weight: 600;">${this.escapeHtml(prod.name)}</td>
          <td><span class="badge badge-secondary">${this.escapeHtml(prod.category)}</span></td>
          <td>${this.formatCurrency(prod.costPrice)}</td>
          <td style="font-weight: 600;">${this.formatCurrency(prod.salePrice)}</td>
          <td style="color: ${margin >= 40 ? 'var(--success)' : margin >= 20 ? 'var(--warning)' : 'var(--danger)'}; font-weight: 600;">
            ${margin}%
          </td>
          <td>
            <strong>${prod.quantity || 0}</strong> <span style="font-size: 0.75rem; color: var(--text-muted);">${prod.unit}</span>
          </td>
          <td>${statusBadge}</td>
          <td style="text-align: right;">
            <div class="table-actions" style="justify-content: flex-end;">
              <button class="btn btn-secondary btn-sm" onclick="app.openLabelModal('${prod.id}')" title="Etiqueta com QR Code e Código de Barras">
                <i data-lucide="qr-code" style="width: 14px; height: 14px;"></i> Etiqueta QR
              </button>
              <button class="btn btn-secondary btn-sm" onclick="app.openAdjustModal('${prod.id}')" title="Ajuste Manual de Balanço">
                <i data-lucide="sliders-horizontal" style="width: 14px; height: 14px;"></i> Ajuste
              </button>
              <button class="btn btn-secondary btn-icon btn-sm" onclick="app.openProductModal('${prod.id}')" title="Editar">
                <i data-lucide="edit" style="width: 14px; height: 14px;"></i>
              </button>
              <button class="btn btn-danger btn-icon btn-sm" onclick="app.deleteProductPrompt('${prod.id}')" title="Excluir">
                <i data-lucide="trash-2" style="width: 14px; height: 14px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  renderProductsCardsMobile(products, isTotallyEmpty) {
    const container = document.getElementById('productsCardsMobileContainer');
    if (!container) return;

    if (isTotallyEmpty) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 40px 16px;">
          <div class="empty-state-icon"><i data-lucide="package-plus"></i></div>
          <h3>Seu estoque está vazio</h3>
          <p>Cadastre seu primeiro produto para começar a operar.</p>
          <button class="btn btn-primary" onclick="app.openProductModal()">
            <i data-lucide="plus-circle"></i> Cadastrar Meu Primeiro Produto
          </button>
        </div>
      `;
      this.refreshIcons();
      return;
    }

    if (products.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; color: var(--text-muted); padding: 30px;">
          Nenhum produto encontrado.
        </div>
      `;
      return;
    }

    container.innerHTML = products.map(prod => {
      const margin = prod.salePrice > 0 ? (((prod.salePrice - prod.costPrice) / prod.salePrice) * 100).toFixed(1) : '0.0';
      const statusBadge = this.getProductStatusBadge(prod.quantity, prod.minStock);

      return `
        <div class="glass-panel prod-card-mobile">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
            <div style="min-width: 0; flex: 1;">
              <span style="font-size: 0.72rem; color: var(--primary); font-weight: 700;">${this.escapeHtml(prod.sku)}</span>
              <h4 style="font-size: 1rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${this.escapeHtml(prod.name)}</h4>
              <span class="badge badge-secondary" style="margin-top: 4px;">${this.escapeHtml(prod.category)}</span>
            </div>
            ${statusBadge}
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.85rem; margin: 12px 0; background: var(--bg-glass-input); padding: 10px; border-radius: var(--radius-md);">
            <div>Custo: <strong>${this.formatCurrency(prod.costPrice)}</strong></div>
            <div>Venda: <strong style="color: var(--success);">${this.formatCurrency(prod.salePrice)}</strong></div>
            <div>Margem: <strong>${margin}%</strong></div>
            <div>Estoque: <strong>${prod.quantity || 0} ${prod.unit}</strong></div>
          </div>

          <div class="prod-card-actions-grid">
            <button class="btn btn-secondary btn-sm" onclick="app.openLabelModal('${prod.id}')">
              <i data-lucide="qr-code" style="width: 16px; height: 16px;"></i> Etiqueta
            </button>
            <button class="btn btn-secondary btn-sm" onclick="app.openAdjustModal('${prod.id}')">
              <i data-lucide="sliders-horizontal" style="width: 16px; height: 16px;"></i> Ajustar
            </button>
            <button class="btn btn-secondary btn-sm" onclick="app.openProductModal('${prod.id}')">
              <i data-lucide="edit" style="width: 16px; height: 16px;"></i> Editar
            </button>
            <button class="btn btn-danger btn-sm" onclick="app.deleteProductPrompt('${prod.id}')">
              <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i> Excluir
            </button>
          </div>
        </div>
      `;
    }).join('');

    this.refreshIcons();
  }

  getProductStatusBadge(quantity, minStock) {
    const q = Number(quantity || 0);
    const m = Number(minStock || 0);

    if (q === 0) return '<span class="badge badge-danger">Sem Estoque</span>';
    if (q <= m) return '<span class="badge badge-warning">Estoque Baixo</span>';
    return '<span class="badge badge-success">Normal</span>';
  }

  /* ==========================================================================
     MODAL DE PRODUTO
     ========================================================================== */
  async openProductModal(productId = null, prefilledSku = null) {
    const modal = document.getElementById('productModal');
    const form = document.getElementById('productForm');
    const title = document.getElementById('productModalTitle');
    const initStockWrap = document.getElementById('prodFormInitialStockWrap');
    const labelBtnWrap = document.getElementById('modalBtnLabelWrap');
    if (!modal || !form) return;

    form.reset();

    if (productId) {
      const prod = await window.dataService.getProductById(productId);
      if (!prod) return;

      title.textContent = 'Editar Produto';
      document.getElementById('prodFormId').value = prod.id;
      document.getElementById('prodFormName').value = prod.name;
      document.getElementById('prodFormSku').value = prod.sku;
      document.getElementById('prodFormCategory').value = prod.category;
      document.getElementById('prodFormUnit').value = prod.unit;
      document.getElementById('prodFormCost').value = Number(prod.costPrice || 0).toFixed(2);
      document.getElementById('prodFormSale').value = Number(prod.salePrice || 0).toFixed(2);
      document.getElementById('prodFormMinStock').value = prod.minStock;

      if (initStockWrap) initStockWrap.style.display = 'none';
      if (labelBtnWrap) labelBtnWrap.style.display = 'block';
    } else {
      title.textContent = 'Cadastrar Novo Produto';
      document.getElementById('prodFormId').value = '';
      if (initStockWrap) initStockWrap.style.display = 'block';
      if (labelBtnWrap) labelBtnWrap.style.display = 'none';

      if (prefilledSku) {
        document.getElementById('prodFormSku').value = prefilledSku;
      } else {
        this.generateRandomSku();
      }
    }

    this.calculateMarginPreview();
    modal.classList.add('active');
  }

  closeProductModal() {
    const modal = document.getElementById('productModal');
    if (modal) modal.classList.remove('active');
  }

  generateRandomSku() {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const skuField = document.getElementById('prodFormSku');
    if (skuField) skuField.value = `SKU-${rand}`;
  }

  calculateMarginPreview() {
    const cost = Number(document.getElementById('prodFormCost')?.value) || 0;
    const sale = Number(document.getElementById('prodFormSale')?.value) || 0;
    const profit = sale - cost;
    const margin = sale > 0 ? ((profit / sale) * 100) : 0;

    const profitEl = document.getElementById('modalPreviewProfit');
    const marginEl = document.getElementById('modalPreviewMargin');

    if (profitEl) {
      profitEl.textContent = this.formatCurrency(profit);
      profitEl.style.color = profit >= 0 ? 'var(--success)' : 'var(--danger)';
    }

    if (marginEl) {
      marginEl.textContent = `${margin.toFixed(1)}%`;
      marginEl.style.color = margin >= 30 ? 'var(--primary)' : margin >= 15 ? 'var(--warning)' : 'var(--danger)';
    }
  }

  async saveProductForm(e) {
    e.preventDefault();

    const id = document.getElementById('prodFormId')?.value || '';
    const productData = {
      id: id || undefined,
      name: document.getElementById('prodFormName').value,
      sku: document.getElementById('prodFormSku').value,
      category: document.getElementById('prodFormCategory').value,
      unit: document.getElementById('prodFormUnit').value,
      costPrice: document.getElementById('prodFormCost').value,
      salePrice: document.getElementById('prodFormSale').value,
      minStock: document.getElementById('prodFormMinStock').value,
      initialQuantity: document.getElementById('prodFormInitialQty')?.value || 0
    };

    try {
      await window.dataService.saveProduct(productData);
      this.showToast(id ? 'Produto atualizado no Firebase!' : 'Novo produto salvo no Firebase!', 'success');
      this.closeProductModal();
      this.renderProducts();
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  async deleteProductPrompt(productId) {
    const prod = await window.dataService.getProductById(productId);
    if (!prod) return;

    if (confirm(`Tem certeza de que deseja excluir o produto "${prod.name}" (SKU: ${prod.sku})?`)) {
      try {
        await window.dataService.deleteProduct(productId);
        this.showToast('Produto excluído com sucesso.', 'info');
        this.renderProducts();
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    }
  }

  /* ==========================================================================
     MODAL DE AJUSTE MANUAL DE ESTOQUE
     ========================================================================== */
  async openAdjustModal(productId) {
    const prod = await window.dataService.getProductById(productId);
    if (!prod) return;

    this.adjustingProductId = productId;
    const modal = document.getElementById('adjustStockModal');
    if (!modal) return;

    document.getElementById('adjustProdName').textContent = prod.name;
    document.getElementById('adjustProdSku').textContent = `SKU: ${prod.sku} | Categoria: ${prod.category}`;
    document.getElementById('adjustCurrentQty').value = `${prod.quantity || 0} ${prod.unit}`;
    document.getElementById('adjustNewQty').value = prod.quantity || 0;
    document.getElementById('adjustReason').value = '';

    this.calculateAdjustDiff();
    modal.classList.add('active');
  }

  closeAdjustModal() {
    const modal = document.getElementById('adjustStockModal');
    if (modal) modal.classList.remove('active');
    this.adjustingProductId = null;
  }

  async calculateAdjustDiff() {
    if (!this.adjustingProductId) return;
    const prod = await window.dataService.getProductById(this.adjustingProductId);
    if (!prod) return;

    const current = Number(prod.quantity || 0);
    const target = Number(document.getElementById('adjustNewQty')?.value) || 0;
    const diff = target - current;

    const display = document.getElementById('adjustDiffDisplay');
    if (display) {
      display.textContent = `${diff > 0 ? '+' : ''}${diff} ${prod.unit}`;
      display.style.color = diff > 0 ? 'var(--success)' : diff < 0 ? 'var(--danger)' : 'var(--text-muted)';
    }
  }

  async submitStockAdjustment() {
    const user = window.dataService.getCurrentUser();
    if (!user) {
      this.showToast('Você precisa estar autenticado para realizar ajustes.', 'error');
      document.getElementById('authModal').classList.add('active');
      return;
    }

    const newQty = document.getElementById('adjustNewQty')?.value;
    const reason = document.getElementById('adjustReason')?.value.trim();

    if (!reason) {
      this.showToast('Informe o motivo obrigatório do ajuste para auditoria.', 'warning');
      return;
    }

    try {
      await window.dataService.adjustStock(this.adjustingProductId, newQty, reason, user);
      this.showToast('Estoque ajustado e registrado no histórico de auditoria!', 'success');
      this.closeAdjustModal();
      this.renderProducts();
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  /* ==========================================================================
     ABA 4: HISTÓRICO & RELATÓRIOS (DESKTOP TABELA + MOBILE CARDS)
     ========================================================================== */
  async renderHistory() {
    await this.filterHistoryList();
  }

  async filterHistoryList() {
    const searchVal = document.getElementById('histSearchInput')?.value || '';
    const typeVal = document.getElementById('histTypeSelect')?.value || 'Todos';
    const startDate = document.getElementById('histStartDate')?.value || '';
    const endDate = document.getElementById('histEndDate')?.value || '';
    const paymentMethod = document.getElementById('histPaymentSelect')?.value || 'Todos';

    const filters = {
      search: searchVal,
      type: typeVal,
      startDate: startDate || null,
      endDate: endDate || null,
      paymentMethod: paymentMethod !== 'Todos' ? paymentMethod : null
    };

    const movements = await window.dataService.getMovements(filters);
    const allMovements = await window.dataService.getMovements();
    const isTotallyEmpty = allMovements.length === 0;

    this.renderHistoryTable(movements, isTotallyEmpty);
    this.renderHistoryCardsMobile(movements, isTotallyEmpty);
  }

  renderHistoryTable(movements, isTotallyEmpty) {
    const tbody = document.getElementById('historyTableBody');
    if (!tbody) return;

    if (isTotallyEmpty) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; padding: 48px 24px;">
            <div class="empty-state">
              <div class="empty-state-icon"><i data-lucide="receipt"></i></div>
              <h3>Nenhuma movimentação registrada</h3>
              <p>Registre sua primeira venda rápida ou entrada de mercadorias no Terminal Operacional.</p>
              <button class="btn btn-primary" onclick="app.switchTab('pos')">
                <i data-lucide="arrow-left-right"></i> Ir para Terminal Operacional
              </button>
            </div>
          </td>
        </tr>
      `;
      this.refreshIcons();
      return;
    }

    if (movements.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 36px;">
            Nenhuma movimentação encontrada com os filtros selecionados.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = movements.map(mov => {
      const isReverted = mov.status === 'Estornada';
      const formattedDate = new Date(mov.date).toLocaleString('pt-BR');
      const typeBadge = this.getMovementTypeBadge(mov.type);
      const totalItemsCount = mov.items ? mov.items.reduce((acc, i) => acc + Number(i.quantity || 0), 0) : 0;

      return `
        <tr class="${isReverted ? 'mov-row-reverted' : ''}">
          <td style="font-size: 0.8rem; color: var(--text-muted);">${formattedDate}</td>
          <td><code style="font-weight: 700; color: var(--text-primary);">${mov.id}</code></td>
          <td>${typeBadge}</td>
          <td>${this.escapeHtml(mov.subtype)}</td>
          <td>${totalItemsCount} un</td>
          <td style="font-weight: 700; color: ${mov.type === 'SAIDA' ? 'var(--mode-saida)' : 'var(--mode-entrada)'};">
            ${this.formatCurrency(mov.total)}
          </td>
          <td>${this.escapeHtml(mov.operatorName)}</td>
          <td>
            <span class="badge ${isReverted ? 'badge-danger' : 'badge-success'}">${mov.status}</span>
          </td>
          <td style="text-align: right;">
            <button class="btn btn-secondary btn-sm" onclick="app.openDetailModal('${mov.id}')">
              <i data-lucide="eye" style="width: 14px; height: 14px;"></i> Ver
            </button>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  // Cards Responsivos para Histórico Mobile
  renderHistoryCardsMobile(movements, isTotallyEmpty) {
    const container = document.getElementById('historyCardsMobileContainer');
    if (!container) return;

    if (isTotallyEmpty) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 40px 16px;">
          <div class="empty-state-icon"><i data-lucide="receipt"></i></div>
          <h3>Nenhuma movimentação</h3>
          <p>Seu histórico de vendas e compras aparecerá aqui.</p>
          <button class="btn btn-primary" onclick="app.switchTab('pos')">
            <i data-lucide="arrow-left-right"></i> Nova Operação
          </button>
        </div>
      `;
      this.refreshIcons();
      return;
    }

    if (movements.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; color: var(--text-muted); padding: 30px;">
          Nenhuma movimentação para os filtros selecionados.
        </div>
      `;
      return;
    }

    container.innerHTML = movements.map(mov => {
      const isReverted = mov.status === 'Estornada';
      const formattedDate = new Date(mov.date).toLocaleString('pt-BR');
      const typeBadge = this.getMovementTypeBadge(mov.type);
      const totalItemsCount = mov.items ? mov.items.reduce((acc, i) => acc + Number(i.quantity || 0), 0) : 0;
      const cardTypeClass = mov.type === 'SAIDA' ? 'type-saida' : mov.type === 'ENTRADA' ? 'type-entrada' : 'type-ajuste';

      return `
        <div class="glass-panel hist-card-mobile ${cardTypeClass} ${isReverted ? 'mov-row-reverted' : ''}">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <span style="font-size: 0.75rem; color: var(--text-muted);">${formattedDate}</span>
            <span class="badge ${isReverted ? 'badge-danger' : 'badge-success'}">${mov.status}</span>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <div>
              <code style="font-weight: 700; color: var(--text-primary); font-size: 0.95rem;">${mov.id}</code>
              <div style="margin-top: 4px;">${typeBadge} <strong style="font-size: 0.82rem; margin-left: 4px;">${this.escapeHtml(mov.subtype)}</strong></div>
            </div>
            <div style="text-align: right;">
              <div style="font-size: 1.15rem; font-weight: 700; color: ${mov.type === 'SAIDA' ? 'var(--mode-saida)' : 'var(--mode-entrada)'};">
                ${this.formatCurrency(mov.total)}
              </div>
              <span style="font-size: 0.75rem; color: var(--text-muted);">${totalItemsCount} unidade(s)</span>
            </div>
          </div>

          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--border-glass);">
            <span style="font-size: 0.75rem; color: var(--text-muted);">Por: ${this.escapeHtml(mov.operatorName)}</span>
            <button class="btn btn-secondary btn-sm" onclick="app.openDetailModal('${mov.id}')">
              <i data-lucide="eye" style="width: 14px; height: 14px;"></i> Detalhes
            </button>
          </div>
        </div>
      `;
    }).join('');

    this.refreshIcons();
  }

  getMovementTypeBadge(type) {
    if (type === 'SAIDA') return '<span class="badge badge-success">Saída</span>';
    if (type === 'ENTRADA') return '<span class="badge badge-warning">Entrada</span>';
    if (type === 'AJUSTE') return '<span class="badge badge-purple">Ajuste</span>';
    return `<span class="badge badge-secondary">${type}</span>`;
  }

  /* ==========================================================================
     MODAL DE DETALHES & ESTORNO
     ========================================================================== */
  async openDetailModal(movementId) {
    const mov = await window.dataService.getMovementById(movementId);
    if (!mov) return;

    this.activeMovementDetail = mov;
    const modal = document.getElementById('movementDetailModal');
    if (!modal) return;

    document.getElementById('movDetailId').textContent = `Movimentação ${mov.id}`;
    document.getElementById('movDetailDate').textContent = new Date(mov.date).toLocaleString('pt-BR');
    document.getElementById('movDetailType').textContent = `${mov.type} - ${mov.subtype}`;
    document.getElementById('movDetailOperator').textContent = mov.operatorName;
    document.getElementById('movDetailPayment').textContent = mov.paymentMethod || '-';

    const statusEl = document.getElementById('movDetailStatus');
    statusEl.textContent = mov.status;
    statusEl.style.color = mov.status === 'Estornada' ? 'var(--danger)' : 'var(--success)';

    const notesWrap = document.getElementById('movDetailNotesWrap');
    const notesEl = document.getElementById('movDetailNotes');
    if (mov.notes || mov.reversalReason || mov.customer || mov.supplier) {
      notesWrap.style.display = 'block';
      let infoText = '';
      if (mov.customer) infoText += `Cliente: ${mov.customer} | `;
      if (mov.supplier) infoText += `Fornecedor: ${mov.supplier} | `;
      if (mov.invoiceNumber) infoText += `NF: ${mov.invoiceNumber} | `;
      if (mov.notes) infoText += `Obs: ${mov.notes} | `;
      if (mov.reversalReason) infoText += `[ESTORNO: ${mov.reversalReason} por ${mov.reversedBy}]`;
      notesEl.textContent = infoText;
    } else {
      notesWrap.style.display = 'none';
    }

    const tbody = document.getElementById('movDetailItemsBody');
    if (tbody) {
      tbody.innerHTML = (mov.items || []).map(i => `
        <tr>
          <td><strong>${this.escapeHtml(i.name)}</strong> <br><small style="color:var(--text-muted);">${i.sku}</small></td>
          <td style="text-align: center;">${i.quantity} ${i.unit}</td>
          <td style="text-align: right;">${this.formatCurrency(i.unitPrice)}</td>
          <td style="text-align: right; font-weight: 700;">${this.formatCurrency(i.subtotal)}</td>
        </tr>
      `).join('');
    }

    const mobileList = document.getElementById('movDetailItemsMobile');
    if (mobileList) {
      mobileList.innerHTML = (mov.items || []).map(i => `
        <div class="mov-detail-item-card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
            <div style="font-weight: 700; font-size: 0.90rem; color: var(--text-primary); line-height: 1.2;">${this.escapeHtml(i.name)}</div>
            <span class="badge badge-secondary" style="font-size: 0.70rem; margin-left: 6px;">${i.sku}</span>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem; color: var(--text-secondary);">
            <span>${i.quantity} ${i.unit} &times; ${this.formatCurrency(i.unitPrice)}</span>
            <strong style="color: var(--primary); font-size: 0.92rem;">${this.formatCurrency(i.subtotal)}</strong>
          </div>
        </div>
      `).join('');
    }

    document.getElementById('movDetailDiscount').textContent = mov.discount ? `- ${this.formatCurrency(mov.discount)}` : 'R$ 0,00';
    document.getElementById('movDetailTotal').textContent = this.formatCurrency(mov.total);

    const btnEstornar = document.getElementById('btnEstornarMov');
    if (btnEstornar) {
      if (mov.status === 'Estornada' || mov.type === 'AJUSTE') {
        btnEstornar.style.display = 'none';
      } else {
        btnEstornar.style.display = 'inline-flex';
      }
    }

    modal.classList.add('active');
    this.refreshIcons();
  }

  closeDetailModal() {
    const modal = document.getElementById('movementDetailModal');
    if (modal) modal.classList.remove('active');
    this.activeMovementDetail = null;
  }

  async promptEstorno() {
    if (!this.activeMovementDetail) return;
    const user = window.dataService.getCurrentUser();
    if (!user) {
      this.showToast('Você precisa estar autenticado para estornar operações.', 'error');
      document.getElementById('authModal').classList.add('active');
      return;
    }

    const reason = prompt(`Confirma o ESTORNO da movimentação ${this.activeMovementDetail.id}?\n\nDigite o motivo do estorno para auditoria:`);
    if (reason === null) return;
    if (!reason.trim()) {
      this.showToast('O motivo do estorno é obrigatório.', 'warning');
      return;
    }

    try {
      await window.dataService.reverseMovement(this.activeMovementDetail.id, reason.trim(), user);
      this.showToast(`Movimentação ${this.activeMovementDetail.id} estornada! Estoque recalculado com concorrência segura.`, 'success');
      this.closeDetailModal();
      this.renderHistory();
      if (this.currentTab === 'dashboard') this.renderDashboard();
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  }

  /* ==========================================================================
     EXPORTAÇÃO CSV & BACKUP/RESTORE JSON
     ========================================================================== */
  async exportHistoryCsv() {
    const movements = await window.dataService.getMovements();
    if (movements.length === 0) {
      this.showToast('Nenhuma movimentação para exportar.', 'warning');
      return;
    }

    const headers = ['ID', 'Data/Hora', 'Tipo', 'Subtipo', 'Status', 'Valor Total (R$)', 'Desconto (R$)', 'Forma Pagamento', 'Operador', 'Cliente/Fornecedor', 'Itens'];
    const rows = movements.map(m => {
      const itemsSummary = m.items ? m.items.map(i => `${i.name} (${i.quantity} ${i.unit})`).join(' | ') : '';
      const entity = m.customer || m.supplier || '';
      return [
        m.id,
        new Date(m.date).toLocaleString('pt-BR'),
        m.type,
        `"${m.subtype}"`,
        m.status,
        (m.total || 0).toFixed(2).replace('.', ','),
        (m.discount || 0).toFixed(2).replace('.', ','),
        `"${m.paymentMethod}"`,
        `"${m.operatorName}"`,
        `"${entity}"`,
        `"${itemsSummary}"`
      ].join(';');
    });

    const csvContent = '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `movimentacoes_omnistock_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    this.showToast('Relatório CSV exportado com sucesso!', 'success');
  }

  async downloadBackupJson() {
    try {
      const backup = await window.dataService.exportBackup();
      const jsonStr = JSON.stringify(backup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `backup_omnistock_v2_${new Date().toISOString().slice(0, 10)}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      this.showToast('Backup completo em nuvem baixado!', 'success');
    } catch (err) {
      this.showToast('Erro ao gerar backup: ' + err.message, 'error');
    }
  }

  async uploadBackupJson(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const json = JSON.parse(e.target.result);
        if (confirm('Restaurar este backup atualizará os dados na sua conta do Firebase. Deseja continuar?')) {
          await window.dataService.restoreBackup(json);
          this.showToast('Backup restaurado no Firebase com sucesso!', 'success');
        }
      } catch (err) {
        this.showToast('Arquivo de backup inválido: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  /* ==========================================================================
     NOTIFICAÇÕES TOAST
     ========================================================================== */
  showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let iconName = 'info';
    if (type === 'success') iconName = 'check-circle-2';
    if (type === 'error') iconName = 'alert-triangle';
    if (type === 'warning') iconName = 'alert-circle';

    toast.innerHTML = `
      <i data-lucide="${iconName}" style="width: 20px; height: 20px; flex-shrink: 0;"></i>
      <span>${this.escapeHtml(message)}</span>
    `;

    container.appendChild(toast);
    this.refreshIcons();

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }

  formatCurrency(value) {
    return Number(value || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}

window.app = new AppController();
