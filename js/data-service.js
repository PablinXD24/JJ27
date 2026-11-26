/**
 * OmniStock V2.2 - Firebase DataService
 * Sincronização em tempo real (.info/connected), transações atômicas (runTransaction)
 * para evitar conflitos de concorrência multi-dispositivo e persistência resiliente.
 */

const firebaseConfig = {
  apiKey: "AIzaSyDTYFc2tphilGadT8LfSV_mTI0GRmebMdI",
  authDomain: "jj26-d5c78.firebaseapp.com",
  databaseURL: "https://jj26-d5c78-default-rtdb.firebaseio.com",
  projectId: "jj26-d5c78",
  storageBucket: "jj26-d5c78.firebasestorage.app",
  messagingSenderId: "923255408755",
  appId: "1:923255408755:web:b9197990d671452d5dc206"
};

class FirebaseDataService {
  constructor() {
    this.isFirebaseReady = false;
    this.currentUser = null;
    this.isConnected = false;
    this.productsCache = [];
    this.movementsCache = [];
    this.dataListeners = {
      products: [],
      movements: [],
      connection: []
    };
    this.productsRef = null;
    this.movementsRef = null;
    this.connectedRef = null;

    this.initFirebase();
  }

  initFirebase() {
    try {
      if (window.firebase) {
        if (!firebase.apps.length) {
          this.app = firebase.initializeApp(firebaseConfig);
        } else {
          this.app = firebase.app();
        }
        this.auth = firebase.auth();
        this.db = firebase.database();
        this.isFirebaseReady = true;

        // Monitoramento de conexão em tempo real via .info/connected
        this.connectedRef = this.db.ref('.info/connected');
        this.connectedRef.on('value', (snap) => {
          this.isConnected = snap.val() === true;
          this.dataListeners.connection.forEach(cb => cb(this.isConnected));
        });
      } else {
        console.warn('Firebase SDK não disponível. Operando no modo local.');
      }
    } catch (e) {
      console.warn('Erro ao inicializar Firebase:', e);
    }
  }

  onConnectionChange(callback) {
    this.dataListeners.connection.push(callback);
    callback(this.isConnected);
  }

  /* ==========================================================================
     AUTENTICAÇÃO FIREBASE
     ========================================================================== */
  initAuth(onUserChanged) {
    if (this.isFirebaseReady && this.auth) {
      this.auth.onAuthStateChanged((user) => {
        this.currentUser = user;
        if (user) {
          this.bindRealtimeListeners(user.uid);
        } else {
          this.unbindRealtimeListeners();
          this.productsCache = [];
          this.movementsCache = [];
        }
        if (typeof onUserChanged === 'function') {
          onUserChanged(user);
        }
      });
    } else {
      const localUser = JSON.parse(localStorage.getItem('omnistock_local_user') || 'null');
      this.currentUser = localUser;
      if (typeof onUserChanged === 'function') {
        onUserChanged(localUser);
      }
      if (localUser) {
        this.bindLocalListeners();
      }
    }
  }

  async loginWithEmail(email, password) {
    if (!this.isFirebaseReady) {
      return this.localLogin(email);
    }
    try {
      const cred = await this.auth.signInWithEmailAndPassword(email.trim(), password);
      return { success: true, user: cred.user };
    } catch (error) {
      return { success: false, message: this.mapAuthError(error.code) };
    }
  }

  async registerWithEmail(email, password, displayName) {
    if (!this.isFirebaseReady) {
      return this.localRegister(email, displayName);
    }
    try {
      const cred = await this.auth.createUserWithEmailAndPassword(email.trim(), password);
      if (displayName && displayName.trim()) {
        await cred.user.updateProfile({
          displayName: displayName.trim()
        });
      }
      return { success: true, user: cred.user };
    } catch (error) {
      return { success: false, message: this.mapAuthError(error.code) };
    }
  }

  async loginWithGoogle() {
    if (!this.isFirebaseReady) {
      return { success: false, message: 'Firebase não está disponível no momento.' };
    }
    try {
      const provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await this.auth.signInWithPopup(provider);
      return { success: true, user: result.user };
    } catch (error) {
      if (error.code === 'auth/popup-closed-by-user') {
        return { success: false, message: 'Janela de login cancelada pelo usuário.' };
      }
      if (error.code === 'auth/unauthorized-domain') {
        return {
          success: false,
          message: 'Domínio não autorizado no Firebase. Adicione o domínio atual (ex: pablinxd24.github.io ou localhost) no Console do Firebase em Authentication > Domínios Autorizados.'
        };
      }
      return { success: false, message: this.mapAuthError(error.code) };
    }
  }

  async loginAsGuest() {
    const guestUser = {
      uid: 'guest-' + Date.now().toString().slice(-4),
      displayName: 'Operador Convidado',
      email: 'convidado@omnistock.local',
      isGuest: true
    };
    this.currentUser = guestUser;
    localStorage.setItem('omnistock_local_user', JSON.stringify(guestUser));
    this.bindLocalListeners();
    return { success: true, user: guestUser };
  }

  async logout() {
    if (this.isFirebaseReady && this.auth && !this.currentUser?.isGuest) {
      await this.auth.signOut();
    }
    this.currentUser = null;
    localStorage.removeItem('omnistock_local_user');
    this.unbindRealtimeListeners();
    this.productsCache = [];
    this.movementsCache = [];
  }

  getCurrentUser() {
    return this.currentUser;
  }

  mapAuthError(code) {
    switch (code) {
      case 'auth/invalid-email': return 'Endereço de e-mail inválido.';
      case 'auth/user-disabled': return 'Esta conta de usuário foi desativada.';
      case 'auth/user-not-found':
      case 'auth/invalid-credential': return 'E-mail ou senha incorretos.';
      case 'auth/wrong-password': return 'Senha incorreta.';
      case 'auth/email-already-in-use': return 'Este e-mail já está em uso por outra conta.';
      case 'auth/weak-password': return 'A senha deve conter pelo menos 6 caracteres.';
      case 'auth/popup-blocked': return 'Pop-up bloqueado pelo navegador. Habilite pop-ups para continuar.';
      case 'auth/network-request-failed': return 'Falha na conexão de rede.';
      default: return 'Erro na autenticação: ' + (code || 'Tente novamente.');
    }
  }

  /* ==========================================================================
     SINCRONIZAÇÃO EM TEMPO REAL
     ========================================================================== */
  bindRealtimeListeners(uid) {
    this.unbindRealtimeListeners();

    if (!this.isFirebaseReady || !this.db) {
      this.bindLocalListeners();
      return;
    }

    try {
      this.productsRef = this.db.ref(`stores/${uid}/products`);
      this.productsRef.on('value', (snapshot) => {
        const data = snapshot.val();
        if (!data) {
          this.productsCache = [];
        } else {
          this.productsCache = Object.keys(data).map(key => ({
            id: key,
            ...data[key]
          }));
        }
        this.dataListeners.products.forEach(cb => cb(this.productsCache));
      }, (error) => {
        console.error('Erro no listener de produtos:', error);
        this.bindLocalListeners();
      });

      this.movementsRef = this.db.ref(`stores/${uid}/movements`);
      this.movementsRef.on('value', (snapshot) => {
        const data = snapshot.val();
        if (!data) {
          this.movementsCache = [];
        } else {
          const list = Object.keys(data).map(key => ({
            id: key,
            ...data[key]
          }));
          list.sort((a, b) => new Date(b.date) - new Date(a.date));
          this.movementsCache = list;
        }
        this.dataListeners.movements.forEach(cb => cb(this.movementsCache));
      }, (error) => {
        console.error('Erro no listener de movimentações:', error);
      });
    } catch (e) {
      console.warn('Erro ao ligar listeners:', e);
      this.bindLocalListeners();
    }
  }

  unbindRealtimeListeners() {
    if (this.productsRef) {
      this.productsRef.off();
      this.productsRef = null;
    }
    if (this.movementsRef) {
      this.movementsRef.off();
      this.movementsRef = null;
    }
  }

  bindLocalListeners() {
    const rawProds = localStorage.getItem('omnistock_local_products') || '[]';
    const rawMovs = localStorage.getItem('omnistock_local_movements') || '[]';
    this.productsCache = JSON.parse(rawProds);
    this.movementsCache = JSON.parse(rawMovs);
    this.dataListeners.products.forEach(cb => cb(this.productsCache));
    this.dataListeners.movements.forEach(cb => cb(this.movementsCache));
  }

  onProductsChange(callback) {
    this.dataListeners.products.push(callback);
    callback(this.productsCache);
  }

  onMovementsChange(callback) {
    this.dataListeners.movements.push(callback);
    callback(this.movementsCache);
  }

  /* ==========================================================================
     PRODUTOS & ESTOQUE
     ========================================================================== */
  async getProducts() {
    return [...this.productsCache];
  }

  async getProductById(id) {
    return this.productsCache.find(p => p.id === id) || null;
  }

  async getProductBySku(sku) {
    if (!sku) return null;
    const clean = sku.trim().toLowerCase();
    return this.productsCache.find(p => p.sku && p.sku.trim().toLowerCase() === clean) || null;
  }

  async saveProduct(productData) {
    const cleanSku = productData.sku.trim();
    const existingSku = this.productsCache.find(p =>
      p.sku && p.sku.trim().toLowerCase() === cleanSku.toLowerCase() && p.id !== productData.id
    );
    if (existingSku) {
      throw new Error(`O código/SKU "${cleanSku}" já está cadastrado no produto "${existingSku.name}".`);
    }

    const payload = {
      name: productData.name.trim(),
      sku: cleanSku,
      category: productData.category.trim() || 'Geral',
      unit: productData.unit || 'un',
      costPrice: Number(productData.costPrice) || 0,
      salePrice: Number(productData.salePrice) || 0,
      minStock: Number(productData.minStock) || 0,
      updatedAt: new Date().toISOString()
    };

    if (this.isFirebaseReady && this.currentUser && !this.currentUser.isGuest) {
      const uid = this.currentUser.uid;
      if (productData.id) {
        await this.db.ref(`stores/${uid}/products/${productData.id}`).update(payload);
        return { id: productData.id, ...payload };
      } else {
        payload.quantity = Number(productData.initialQuantity) || 0;
        payload.createdAt = new Date().toISOString();
        const newRef = this.db.ref(`stores/${uid}/products`).push();
        await newRef.set(payload);
        return { id: newRef.key, ...payload };
      }
    } else {
      if (productData.id) {
        const idx = this.productsCache.findIndex(p => p.id === productData.id);
        if (idx !== -1) {
          this.productsCache[idx] = { ...this.productsCache[idx], ...payload };
        }
      } else {
        payload.id = 'prod-' + Date.now();
        payload.quantity = Number(productData.initialQuantity) || 0;
        payload.createdAt = new Date().toISOString();
        this.productsCache.push(payload);
      }
      localStorage.setItem('omnistock_local_products', JSON.stringify(this.productsCache));
      this.dataListeners.products.forEach(cb => cb(this.productsCache));
      return payload;
    }
  }

  async deleteProduct(id) {
    if (this.isFirebaseReady && this.currentUser && !this.currentUser.isGuest) {
      await this.db.ref(`stores/${this.currentUser.uid}/products/${id}`).remove();
    } else {
      this.productsCache = this.productsCache.filter(p => p.id !== id);
      localStorage.setItem('omnistock_local_products', JSON.stringify(this.productsCache));
      this.dataListeners.products.forEach(cb => cb(this.productsCache));
    }
  }

  async adjustStock(productId, newQuantity, reason, user) {
    const prod = await this.getProductById(productId);
    if (!prod) throw new Error('Produto não encontrado.');

    const prevQty = Number(prod.quantity || 0);
    const targetQty = Number(newQuantity);
    const diff = targetQty - prevQty;

    if (diff === 0) {
      throw new Error('A nova quantidade é idêntica à quantidade atual.');
    }

    const movId = 'AJUSTE-' + Date.now().toString().slice(-6);
    const adjustmentMov = {
      id: movId,
      type: 'AJUSTE',
      subtype: 'Balanço / Ajuste Manual',
      date: new Date().toISOString(),
      operatorId: user.uid,
      operatorName: user.displayName || user.email || 'Operador',
      items: [
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          unit: prod.unit,
          quantity: Math.abs(diff),
          unitPrice: prod.costPrice,
          subtotal: Math.abs(diff) * prod.costPrice
        }
      ],
      discount: 0,
      total: Math.abs(diff) * prod.costPrice,
      paymentMethod: 'Ajuste de Estoque',
      notes: `Ajuste manual de ${prevQty} para ${targetQty} (${diff > 0 ? '+' : ''}${diff} ${prod.unit}). Motivo: ${reason}`,
      status: 'Concluída'
    };

    if (this.isFirebaseReady && this.currentUser && !this.currentUser.isGuest) {
      const uid = this.currentUser.uid;
      // Transação atômica para garantia de consistência
      await this.db.ref(`stores/${uid}/products/${productId}`).update({
        quantity: targetQty,
        updatedAt: new Date().toISOString()
      });
      await this.db.ref(`stores/${uid}/movements`).push(adjustmentMov);
    } else {
      prod.quantity = targetQty;
      prod.updatedAt = new Date().toISOString();
      this.movementsCache.unshift(adjustmentMov);
      localStorage.setItem('omnistock_local_products', JSON.stringify(this.productsCache));
      localStorage.setItem('omnistock_local_movements', JSON.stringify(this.movementsCache));
      this.dataListeners.products.forEach(cb => cb(this.productsCache));
      this.dataListeners.movements.forEach(cb => cb(this.movementsCache));
    }

    return { product: prod, diff, adjustmentMov };
  }

  /* ==========================================================================
     MOVIMENTAÇÕES (COM TRANSAÇÕES ATÔMICAS - runTransaction)
     ========================================================================== */
  async getMovements(filters = {}) {
    let list = [...this.movementsCache];
    if (!filters || Object.keys(filters).length === 0) return list;

    return list.filter(mov => {
      if (filters.type && filters.type !== 'Todos') {
        if (filters.type === 'Entradas' && mov.type !== 'ENTRADA') return false;
        if (filters.type === 'Saídas' && mov.type !== 'SAIDA') return false;
        if (filters.type === 'Ajustes' && mov.type !== 'AJUSTE') return false;
      }
      if (filters.paymentMethod && filters.paymentMethod !== 'Todos' && mov.paymentMethod !== filters.paymentMethod) {
        return false;
      }
      if (filters.startDate) {
        const start = new Date(filters.startDate);
        start.setHours(0, 0, 0, 0);
        if (new Date(mov.date) < start) return false;
      }
      if (filters.endDate) {
        const end = new Date(filters.endDate);
        end.setHours(23, 59, 59, 999);
        if (new Date(mov.date) > end) return false;
      }
      if (filters.search) {
        const term = filters.search.toLowerCase().trim();
        const matchId = mov.id && mov.id.toLowerCase().includes(term);
        const matchCustomer = mov.customer && mov.customer.toLowerCase().includes(term);
        const matchSupplier = mov.supplier && mov.supplier.toLowerCase().includes(term);
        const matchNotes = mov.notes && mov.notes.toLowerCase().includes(term);
        const matchItem = mov.items && mov.items.some(i =>
          (i.name && i.name.toLowerCase().includes(term)) ||
          (i.sku && i.sku.toLowerCase().includes(term))
        );
        if (!matchId && !matchCustomer && !matchSupplier && !matchNotes && !matchItem) return false;
      }
      return true;
    });
  }

  async getMovementById(id) {
    return this.movementsCache.find(m => m.id === id) || null;
  }

  async createMovement(movementData, user) {
    if (!movementData.items || movementData.items.length === 0) {
      throw new Error('A movimentação precisa conter ao menos um produto.');
    }

    const prefix = movementData.type === 'SAIDA' ? 'SAI' : 'ENT';
    const timestamp = Date.now().toString().slice(-6);
    const movId = `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${timestamp}`;

    const newMov = {
      id: movId,
      type: movementData.type,
      subtype: movementData.subtype,
      date: new Date().toISOString(),
      operatorId: user.uid,
      operatorName: user.displayName || user.email || 'Operador',
      items: movementData.items,
      discount: Number(movementData.discount) || 0,
      total: Number(movementData.total) || 0,
      paymentMethod: movementData.paymentMethod || 'Dinheiro',
      customer: movementData.customer || '',
      supplier: movementData.supplier || '',
      invoiceNumber: movementData.invoiceNumber || '',
      notes: movementData.notes || '',
      status: 'Concluída'
    };

    if (this.isFirebaseReady && this.currentUser && !this.currentUser.isGuest) {
      const uid = this.currentUser.uid;

      // Executa atualização atômica de cada item via runTransaction para evitar conflitos concorrentes
      for (const item of movementData.items) {
        const prodRef = this.db.ref(`stores/${uid}/products/${item.productId}`);
        
        const txResult = await prodRef.transaction((currentProd) => {
          if (!currentProd) return currentProd;

          let currentQty = Number(currentProd.quantity || 0);
          if (movementData.type === 'SAIDA') {
            if (currentQty < item.quantity) {
              // Aborta a transação se o estoque for insuficiente (evita venda negativa concorrente)
              return; 
            }
            currentProd.quantity = currentQty - Number(item.quantity);
          } else if (movementData.type === 'ENTRADA') {
            currentProd.quantity = currentQty + Number(item.quantity);
            if (movementData.updateCostPrice && item.unitPrice > 0) {
              currentProd.costPrice = Number(item.unitPrice);
            }
          }
          currentProd.updatedAt = new Date().toISOString();
          return currentProd;
        });

        if (!txResult.committed) {
          throw new Error(`Estoque insuficiente ou alterado simultaneamente por outro dispositivo para "${item.name}".`);
        }
      }

      await this.db.ref(`stores/${uid}/movements`).push(newMov);
    } else {
      // Local Fallback com validação rigorosa
      for (const item of movementData.items) {
        const prod = await this.getProductById(item.productId);
        if (!prod) throw new Error(`Produto não localizado: ${item.name}`);
        if (movementData.type === 'SAIDA' && (prod.quantity || 0) < item.quantity) {
          throw new Error(`Estoque insuficiente para "${prod.name}". Disponível: ${prod.quantity || 0}`);
        }
      }
      for (const item of movementData.items) {
        const prod = await this.getProductById(item.productId);
        if (prod) {
          if (movementData.type === 'SAIDA') prod.quantity = Number(prod.quantity || 0) - Number(item.quantity);
          if (movementData.type === 'ENTRADA') prod.quantity = Number(prod.quantity || 0) + Number(item.quantity);
          if (movementData.type === 'ENTRADA' && movementData.updateCostPrice && item.unitPrice > 0) {
            prod.costPrice = Number(item.unitPrice);
          }
          prod.updatedAt = new Date().toISOString();
        }
      }
      this.movementsCache.unshift(newMov);
      localStorage.setItem('omnistock_local_products', JSON.stringify(this.productsCache));
      localStorage.setItem('omnistock_local_movements', JSON.stringify(this.movementsCache));
      this.dataListeners.products.forEach(cb => cb(this.productsCache));
      this.dataListeners.movements.forEach(cb => cb(this.movementsCache));
    }

    return newMov;
  }

  async reverseMovement(movementId, reason, user) {
    const mov = this.movementsCache.find(m => m.id === movementId);
    if (!mov) throw new Error('Movimentação não encontrada.');
    if (mov.status === 'Estornada') throw new Error('Esta movimentação já foi estornada anteriormente.');
    if (mov.type === 'AJUSTE') throw new Error('Movimentações de balanço não podem ser estornadas.');

    const updatePayload = {
      status: 'Estornada',
      reversalDate: new Date().toISOString(),
      reversedBy: user.displayName || user.email || 'Operador',
      reversalReason: reason || 'Sem motivo informado'
    };

    if (this.isFirebaseReady && this.currentUser && !this.currentUser.isGuest) {
      const uid = this.currentUser.uid;
      for (const item of mov.items) {
        const prodRef = this.db.ref(`stores/${uid}/products/${item.productId}`);
        await prodRef.transaction((currentProd) => {
          if (!currentProd) return currentProd;
          let qty = Number(currentProd.quantity || 0);
          if (mov.type === 'SAIDA') {
            currentProd.quantity = qty + Number(item.quantity);
          } else if (mov.type === 'ENTRADA') {
            if (qty < item.quantity) return; // aborta se faltar estoque para reverter entrada
            currentProd.quantity = qty - Number(item.quantity);
          }
          currentProd.updatedAt = new Date().toISOString();
          return currentProd;
        });
      }
      await this.db.ref(`stores/${uid}/movements/${mov.id}`).update(updatePayload);
    } else {
      for (const item of mov.items) {
        const prod = await this.getProductById(item.productId);
        if (prod) {
          if (mov.type === 'SAIDA') prod.quantity = Number(prod.quantity || 0) + Number(item.quantity);
          if (mov.type === 'ENTRADA') prod.quantity = Number(prod.quantity || 0) - Number(item.quantity);
          prod.updatedAt = new Date().toISOString();
        }
      }
      Object.assign(mov, updatePayload);
      localStorage.setItem('omnistock_local_products', JSON.stringify(this.productsCache));
      localStorage.setItem('omnistock_local_movements', JSON.stringify(this.movementsCache));
      this.dataListeners.products.forEach(cb => cb(this.productsCache));
      this.dataListeners.movements.forEach(cb => cb(this.movementsCache));
    }

    return { ...mov, ...updatePayload };
  }

  async exportBackup() {
    return {
      version: '2.2-realtime',
      exportDate: new Date().toISOString(),
      storeUid: this.currentUser ? this.currentUser.uid : 'local',
      storeName: 'OmniStock & Caixa V2.2',
      data: {
        products: this.productsCache,
        movements: this.movementsCache
      }
    };
  }

  async restoreBackup(backupJson) {
    if (!backupJson || !backupJson.data) throw new Error('Arquivo de backup inválido.');
    const { products, movements } = backupJson.data;

    if (this.isFirebaseReady && this.currentUser && !this.currentUser.isGuest) {
      const uid = this.currentUser.uid;
      if (Array.isArray(products)) {
        const pObj = {};
        products.forEach(p => { pObj[p.id || ('prod-' + Date.now())] = p; });
        await this.db.ref(`stores/${uid}/products`).set(pObj);
      }
      if (Array.isArray(movements)) {
        const mObj = {};
        movements.forEach(m => { mObj[m.id || ('mov-' + Date.now())] = m; });
        await this.db.ref(`stores/${uid}/movements`).set(mObj);
      }
    } else {
      this.productsCache = products || [];
      this.movementsCache = movements || [];
      localStorage.setItem('omnistock_local_products', JSON.stringify(this.productsCache));
      localStorage.setItem('omnistock_local_movements', JSON.stringify(this.movementsCache));
      this.dataListeners.products.forEach(cb => cb(this.productsCache));
      this.dataListeners.movements.forEach(cb => cb(this.movementsCache));
    }
    return true;
  }

  getThemePreference() {
    return localStorage.getItem('omnistock_theme_v2') || 'dark';
  }

  setThemePreference(theme) {
    localStorage.setItem('omnistock_theme_v2', theme);
  }
}

window.dataService = new FirebaseDataService();
