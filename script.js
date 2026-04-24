let scene, camera, renderer, controls;
let currentGroup = null;

// For Builder Mode
let isBuilderMode = false;
let customNodes = [];
let raycaster = new THREE.Raycaster();
let mouse = new THREE.Vector2();

const INFO = {
    basic: {
        title: "기본 구조 (Basic)",
        shared: "0개",
        ratio: "1 : 4",
        mineral: "-",
        desc: "규소(Si) 1개를 중심으로 4개의 산소(O)가 사면체의 꼭짓점에 위치하는 가장 기본적인 구조입니다. 모든 규산염 광물의 뼈대가 됩니다."
    },
    isolated: {
        title: "독립형 구조 (Isolated)",
        shared: "0개",
        ratio: "1 : 4",
        mineral: "감람석 (Olivine)",
        desc: "규산염 사면체들이 서로 산소를 공유하지 않고 독립적으로 존재하는 구조입니다. 사면체 사이는 철(Fe)이나 마그네슘(Mg) 같은 양이온이 결합하여 안정화됩니다."
    },
    singleChain: {
        title: "단사슬 구조 (Single Chain)",
        shared: "2개",
        ratio: "1 : 3",
        mineral: "휘석 (Pyroxene)",
        desc: "각 사면체가 양쪽의 다른 사면체와 산소를 2개씩 공유하여 길게 이어진 한 줄의 사슬 모양을 이룹니다. 공유하는 산소가 많아질수록 구조가 복잡해집니다."
    },
    doubleChain: {
        title: "복사슬 구조 (Double Chain)",
        shared: "2~3개 (평균 2.5개)",
        ratio: "4 : 11",
        mineral: "각섬석 (Amphibole)",
        desc: "단사슬 두 개가 나란히 연결되어 산소를 2개 또는 3개씩 교대로 공유하는 이중 사슬 구조입니다. 단사슬보다 결합이 더 단단해집니다."
    },
    sheet: {
        title: "판상 구조 (Sheet)",
        shared: "3개",
        ratio: "2 : 5",
        mineral: "흑운모 (Biotite)",
        desc: "사면체들이 한 평면 상에서 3개의 산소를 공유하여 넓은 2차원 판 모양을 이루는 구조입니다. 이 판들이 겹겹이 쌓여있어 한 방향으로 얇게 쪼개지는 방개(Cleavage) 발달이 특징입니다."
    },
    framework: {
        title: "망상 구조 (Framework)",
        shared: "4개",
        ratio: "1 : 2",
        mineral: "석영 (Quartz), 장석 (Feldspar)",
        desc: "모든 사면체가 4개의 산소를 모두 이웃한 사면체와 공유하여 3차원적인 그물(망상) 구조를 이룹니다. 규소와 산소의 비율이 가장 높고, 결합이 매우 안정적이어서 풍화에 가장 강합니다."
    }
};

// Tetrahedron mathematical constants
const R = 2.5; // Bond length scaling
const z_base = -R / 3;
const r_base = R * Math.sqrt(8/9);

// Base vertices (Oriented UP for Kagome lattice regular hexagons)
const v1 = new THREE.Vector3(0, 0, R); 
const v2 = new THREE.Vector3(r_base * Math.sqrt(3)/2, -r_base/2, z_base); // Bottom-right
const v3 = new THREE.Vector3(0, r_base, z_base); // Top
const v4 = new THREE.Vector3(-r_base * Math.sqrt(3)/2, -r_base/2, z_base); // Bottom-left

class StructureBuilder {
    constructor() {
        this.siPositions = [];
        this.oPositions = [];
        this.threshold = 1.2; // Increased to allow Sodalite cage angular approximations to fuse 
    }
    
    addTetrahedron(pos, rotOrQuat = 0) {
        this.siPositions.push(pos.clone());
        let q;
        if (rotOrQuat instanceof THREE.Quaternion) {
            q = rotOrQuat;
        } else {
            q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), rotOrQuat);
        }
        const oxygens = [v1, v2, v3, v4].map(v => v.clone().applyQuaternion(q).add(pos));
        
        oxygens.forEach(o => {
            let exists = false;
            for(let j = 0; j < this.oPositions.length; j++) {
                if(o.distanceTo(this.oPositions[j]) < this.threshold) {
                    // Average the position to distribute the stretch naturally (like a relaxed spring)
                    this.oPositions[j].add(o).multiplyScalar(0.5);
                    exists = true;
                    break;
                }
            }
            if(!exists) {
                this.oPositions.push(o);
            }
        });
    }

    build() {
        const group = new THREE.Group();
        
        // Materials optimized for visual clarity
        const siMat = new THREE.MeshPhysicalMaterial({ 
            color: 0x00d2ff, 
            metalness: 0.2,
            roughness: 0.1,
            clearcoat: 0.8,
            clearcoatRoughness: 0.2
        });
        const oMat = new THREE.MeshPhysicalMaterial({ 
            color: 0xff4b2b, 
            metalness: 0.1,
            roughness: 0.2,
            clearcoat: 0.5
        });
        const bondMat = new THREE.MeshPhongMaterial({ 
            color: 0xffffff, 
            transparent: true, 
            opacity: 0.7 
        });
        
        // Sizes
        const siGeom = new THREE.SphereGeometry(0.6, 32, 32);
        const oGeom = new THREE.SphereGeometry(0.9, 32, 32);

        this.siPositions.forEach((si, idx) => {
            const mesh = new THREE.Mesh(siGeom, siMat);
            mesh.position.copy(si);
            mesh.userData = { type: 'si', index: idx, absPos: si.clone() };
            group.add(mesh);
            
            // Find 4 closest oxygens to draw bonds and transparent faces
            const closestO = [...this.oPositions]
                .sort((a,b) => a.distanceTo(si) - b.distanceTo(si))
                .slice(0, 4);
                
            closestO.forEach(o => {
                const p = o.clone().sub(si);
                const bondLength = p.length();
                const bond = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, bondLength, 12), bondMat);
                bond.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.clone().normalize());
                bond.position.copy(p).multiplyScalar(0.5).add(si);
                group.add(bond);
            });

            // Add subtle transparent face to emphasize the tetrahedron shape
            const shapeGeom = new THREE.BufferGeometry();
            const [o1, o2, o3, o4] = closestO;
            const vertices = new Float32Array([
                o1.x, o1.y, o1.z,  o2.x, o2.y, o2.z,  o3.x, o3.y, o3.z,
                o1.x, o1.y, o1.z,  o3.x, o3.y, o3.z,  o4.x, o4.y, o4.z,
                o1.x, o1.y, o1.z,  o4.x, o4.y, o4.z,  o2.x, o2.y, o2.z,
                o2.x, o2.y, o2.z,  o4.x, o4.y, o4.z,  o3.x, o3.y, o3.z
            ]);
            shapeGeom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
            shapeGeom.computeVertexNormals();
            const shapeMat = new THREE.MeshPhongMaterial({ 
                color: 0x00d2ff, 
                transparent: true, 
                opacity: 0.15, 
                side: THREE.DoubleSide, 
                depthWrite: false 
            });
            const shape = new THREE.Mesh(shapeGeom, shapeMat);
            group.add(shape);
        });

        this.oPositions.forEach(o => {
            const mesh = new THREE.Mesh(oGeom, oMat);
            mesh.position.copy(o);
            mesh.userData = { type: 'o', absPos: o.clone() };
            group.add(mesh);
        });

        // Center the entire structure
        const box = new THREE.Box3().setFromObject(group);
        const center = box.getCenter(new THREE.Vector3());
        group.position.sub(center);

        return group;
    }
}

function init() {
    const container = document.getElementById('canvas-container');
    
    scene = new THREE.Scene();
    
    camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 1000);
    camera.position.set(0, 18, 25);
    
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Performance optimization
    container.appendChild(renderer.domElement);
    
    controls = new THREE.TrackballControls(camera, renderer.domElement);
    controls.rotateSpeed = 3.0;
    controls.zoomSpeed = 1.2;
    controls.panSpeed = 0.8;
    controls.noZoom = false;
    controls.noPan = false;
    controls.staticMoving = false;
    controls.dynamicDampingFactor = 0.15;
    controls.maxDistance = 60;
    controls.minDistance = 5;
    
    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    
    const dirLight1 = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight1.position.set(10, 20, 15);
    scene.add(dirLight1);

    const dirLight2 = new THREE.DirectionalLight(0x00d2ff, 0.5);
    dirLight2.position.set(-15, -10, -15);
    scene.add(dirLight2);
    
    window.addEventListener('resize', onWindowResize);
    
    setupUI();
    loadStructure('basic');
    animate();
}

function generateStructure(type) {
    const builder = new StructureBuilder();
    if (type === 'basic') builder.threshold = 3.5; // High threshold for manual free building to auto-snap rings
    const pos = [ new THREE.Vector3(0,0,0) ];
    
    const getO = (idx, rot) => {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), rot);
        return [v1, v2, v3, v4][idx-1].clone().applyQuaternion(q);
    };

    // Helper to build a horizontal straight-backbone chain (using ^ and v)
    // Starts with ^ (rot=0) or v (rot=PI)
    function buildHorizontalChain(length, startPos, startRot) {
        let nodes = [];
        let p = startPos.clone();
        let r = startRot;
        nodes.push({p: p.clone(), r: r});
        
        for(let i=1; i<length; i++) {
            if(r === 0) { // Current is ^, next is v
                // ^ shares Bottom-Right (v2) with v's Top-Left (v2_rot)
                let sharedWorld = p.clone().add(getO(2, 0));
                r = Math.PI;
                p = sharedWorld.sub(getO(2, Math.PI));
            } else { // Current is v, next is ^
                // v shares Top-Right (v4_rot) with ^'s Bottom-Left (v4)
                let sharedWorld = p.clone().add(getO(4, Math.PI));
                r = 0;
                p = sharedWorld.sub(getO(4, 0));
            }
            nodes.push({p: p.clone(), r: r});
        }
        return nodes;
    }

    switch(type) {
        case 'basic': {
            pos.length = 0;
            if (customNodes.length === 0) {
                customNodes.push({ p: new THREE.Vector3(0,0,0), r: 0 });
            }
            customNodes.forEach(node => builder.addTetrahedron(node.p, node.r));
            break;
        }
            
        case 'isolated':
            pos.length = 0;
            // 5 isolated tetrahedra (1 center, 4 surrounding)
            builder.addTetrahedron(new THREE.Vector3(0, 0, 0), 0);
            for(let i=0; i<4; i++) {
                let angle = (i / 4) * Math.PI * 2;
                let radius = 12; // Far enough apart to not share oxygens
                // Add varied rotation to emphasize independence
                builder.addTetrahedron(new THREE.Vector3(Math.cos(angle)*radius, Math.sin(angle)*radius, 0), angle + Math.PI/4);
            }
            break;
            
        case 'singleChain': {
            pos.length = 0;
            // Horizontal straight backbone to perfectly match the orientation
            buildHorizontalChain(8, new THREE.Vector3(0,0,0), 0).forEach(node => builder.addTetrahedron(node.p, node.r));
            break;
        }
            
        case 'doubleChain': {
            pos.length = 0;
            // Match the horizontal Double Chain diagram with regular hexagons
            const topChain = buildHorizontalChain(8, new THREE.Vector3(0,0,0), 0); // Starts with ^
            // B1 is at (0, -4*r_base) relative to T1(0,0) to form perfect hexagons
            const bottomChain = buildHorizontalChain(8, new THREE.Vector3(0, -4 * r_base, 0), Math.PI); // Starts with v
            
            topChain.forEach(node => builder.addTetrahedron(node.p, node.r));
            bottomChain.forEach(node => builder.addTetrahedron(node.p, node.r));
            break;
        }
            
        case 'sheet': {
            pos.length = 0;
            // Generate 4 rows to show the 2D sheet pattern (Kagome lattice)
            for(let row=0; row<4; row++) {
                let startPos, startRot;
                if(row % 2 === 0) { // Top rows of hexagons (Row 0, 2)
                    startPos = new THREE.Vector3(0, -row * 3 * r_base, 0); // 0, -6r...
                    startRot = 0; // Starts with ^
                } else { // Bottom rows of hexagons (Row 1, 3)
                    startPos = new THREE.Vector3(0, -(row-1) * 3 * r_base - 4 * r_base, 0); // -4r, -10r...
                    startRot = Math.PI; // Starts with v
                }
                const chain = buildHorizontalChain(8, startPos, startRot);
                chain.forEach(node => builder.addTetrahedron(node.p, node.r));
            }
            break;
        }
            
        case 'framework': {
            pos.length = 0;
            // Generate a Sodalite cage (Truncated Octahedron) for the spherical framework
            const coords = [];
            for (let sign1 of [-1, 1]) {
                for (let sign2 of [-1, 1]) {
                    coords.push(new THREE.Vector3(0, sign1*1, sign2*2));
                    coords.push(new THREE.Vector3(0, sign1*2, sign2*1));
                    coords.push(new THREE.Vector3(sign1*1, 0, sign2*2));
                    coords.push(new THREE.Vector3(sign1*2, 0, sign2*1));
                    coords.push(new THREE.Vector3(sign1*1, sign2*2, 0));
                    coords.push(new THREE.Vector3(sign1*2, sign2*1, 0));
                }
            }
            
            const uniqueCoords = [];
            for (let c of coords) {
                if (!uniqueCoords.some(u => u.distanceTo(c) < 0.1)) {
                    uniqueCoords.push(c);
                }
            }

            // The angle between center and vertex in a Truncated Octahedron matches the tetrahedron angle almost perfectly!
            const D = 1.95 * R; // Edge length. Slightly less than 2*R to ensure corner-sharing fuse.
            const scale = D / Math.sqrt(2);
            uniqueCoords.forEach(c => c.multiplyScalar(scale));

            for (let i=0; i<uniqueCoords.length; i++) {
                const P = uniqueCoords[i];
                const neighbors = [];
                for (let j=0; j<uniqueCoords.length; j++) {
                    if (i === j) continue;
                    if (P.distanceTo(uniqueCoords[j]) < D * 1.1) {
                        neighbors.push(uniqueCoords[j]);
                    }
                }
                
                if (neighbors.length === 3) {
                    // Identify the hex-hex neighbor (furthest distance sum to other neighbors)
                    let hexNeighbor = neighbors[0];
                    let maxDistSum = 0;
                    for (let n of neighbors) {
                        let distSum = 0;
                        for (let other of neighbors) {
                            if (n !== other) distSum += n.distanceTo(other);
                        }
                        if (distSum > maxDistSum) {
                            maxDistSum = distSum;
                            hexNeighbor = n;
                        }
                    }

                    // 1. Point the Top apex (v1) radially OUTWARD
                    const N = P.clone().normalize();
                    const q1 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1), N);
                    
                    // 2. Rotate around N to align one basal oxygen (v3) towards the hex-hex neighbor
                    const v3_local = v3.clone().applyQuaternion(q1);
                    const targetDir = hexNeighbor.clone().sub(P);
                    
                    // Project onto tangent plane
                    const targetProj = targetDir.clone().sub(N.clone().multiplyScalar(targetDir.dot(N))).normalize();
                    const v3Proj = v3_local.clone().sub(N.clone().multiplyScalar(v3_local.dot(N))).normalize();
                    
                    let angle = Math.acos(Math.max(-1, Math.min(1, v3Proj.dot(targetProj))));
                    const cross = v3Proj.clone().cross(targetProj);
                    if (cross.dot(N) < 0) angle = -angle;
                    
                    const q2 = new THREE.Quaternion().setFromAxisAngle(N, angle);
                    const qFinal = q2.multiply(q1);
                    
                    builder.addTetrahedron(P, qFinal);
                }
            }
            break;
        }
    }

    pos.forEach(p => builder.addTetrahedron(p));
    const group = builder.build();
    
    // Automatically center the generated structure
    const box = new THREE.Box3().setFromObject(group);
    const center = box.getCenter(new THREE.Vector3());
    group.position.sub(center);
    
    return group;
}

function updateStatsOverlay() {
    if (!currentGroup) return;
    let si = 0, o = 0;
    currentGroup.children.forEach(c => {
        if (c.userData && c.userData.type === 'si') si++;
        else if (c.userData && c.userData.type === 'o') o++;
    });
    document.getElementById('stat-si').innerText = si;
    document.getElementById('stat-o').innerText = o;
    
    // Normalize ratio to Si = 1, rounding Oxygen to 1 decimal place
    let ratioO = si > 0 ? (o / si).toFixed(1) : 0;
    document.getElementById('stat-ratio').innerText = `1 : ${ratioO}`;
}

function rebuildCustomStructure() {
    if (!isBuilderMode || !currentGroup) return;
    
    const oldRot = currentGroup.rotation.clone();
    scene.remove(currentGroup);
    
    currentGroup = generateStructure('basic');
    currentGroup.rotation.copy(oldRot);
    scene.add(currentGroup);
    
    updateStatsOverlay();
}

function loadStructure(type) {
    isBuilderMode = (type === 'basic');
    document.getElementById('stats-overlay').style.display = isBuilderMode ? 'block' : 'none';

    if (currentGroup) {
        // Simple scale out animation
        gsap.to(currentGroup.scale, {
            x: 0.001, y: 0.001, z: 0.001, 
            duration: 0.3, 
            onComplete: () => {
                scene.remove(currentGroup);
                createNewStructure(type);
            }
        });
    } else {
        createNewStructure(type);
    }

    // Update Info Panel
    const info = INFO[type];
    document.getElementById('info-title').innerText = info.title;
    document.getElementById('info-shared').innerText = info.shared;
    document.getElementById('info-ratio').innerText = info.ratio;
    document.getElementById('info-mineral').innerText = info.mineral;
    document.getElementById('info-desc').innerText = info.desc;
    
    // Highlight effect on info panel
    gsap.fromTo("#info-panel", 
        { boxShadow: "0 0 30px rgba(0, 210, 255, 0.4)" },
        { boxShadow: "inset 0 2px 10px rgba(0,0,0,0.2)", duration: 1 }
    );
}

function createNewStructure(type) {
    currentGroup = generateStructure(type);
    
    // Scale in animation
    currentGroup.scale.set(0.001, 0.001, 0.001);

    scene.add(currentGroup);
    
    if (isBuilderMode) updateStatsOverlay();

    gsap.to(currentGroup.scale, { 
        x: 1, y: 1, z: 1, 
        duration: 0.8, 
        ease: "back.out(1.5)" 
    });
}

function setupUI() {
    document.querySelectorAll('.menu-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.menu-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            loadStructure(e.currentTarget.dataset.type);
        });
    });

    // Builder Mode interactions
    const dom = document.getElementById('canvas-container');
    
    let pointerDownPos = new THREE.Vector2();
    let isDragging = false;

    dom.addEventListener('pointerdown', (e) => {
        if (!isBuilderMode) return;
        pointerDownPos.set(e.clientX, e.clientY);
        isDragging = false;
    });

    dom.addEventListener('pointermove', (e) => {
        if (!isBuilderMode || !currentGroup) return;
        
        if (pointerDownPos.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 5) {
            isDragging = true;
        }

        const rect = dom.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(currentGroup.children);
        const hit = intersects.find(x => x.object.userData && (x.object.userData.type === 'o' || x.object.userData.type === 'si'));
        if (hit) dom.style.cursor = 'pointer';
        else dom.style.cursor = 'default';
    });

    // Handle both mouse and touch via pointerup
    dom.addEventListener('pointerup', (e) => {
        if (!isBuilderMode || !currentGroup || isDragging) return;
        
        const rect = dom.getBoundingClientRect();
        mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        
        raycaster.setFromCamera(mouse, camera);
        const intersects = raycaster.intersectObjects(currentGroup.children);
        
        const hit = intersects.find(x => x.object.userData && (x.object.userData.type === 'o' || x.object.userData.type === 'si'));
        
        if (hit) {
            if (hit.object.userData.type === 'si') {
                const idx = hit.object.userData.index;
                if (customNodes.length > 1) { // Prevent deleting the very last one
                    customNodes.splice(idx, 1);
                    rebuildCustomStructure();
                }
            } else if (hit.object.userData.type === 'o') {
                const clickedO = hit.object.userData.absPos;
                
                let nearestSi = null;
                let minDist = Infinity;
                customNodes.forEach(node => {
                    const d = node.p.distanceTo(clickedO);
                    if (d < minDist) {
                        minDist = d;
                        nearestSi = node.p;
                    }
                });
                
                if (nearestSi) {
                    const dir = clickedO.clone().sub(nearestSi).normalize();
                    const newSi = clickedO.clone().add(dir.clone().multiplyScalar(R));
                    
                    let occupied = false;
                    for(let node of customNodes) {
                        if (node.p.distanceTo(newSi) < R * 0.5) {
                            occupied = true; break;
                        }
                    }
                    
                    if (!occupied) {
                        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1), dir.clone().negate());
                        customNodes.push({ p: newSi, r: q });
                        rebuildCustomStructure();
                    }
                }
            }
        }
    });

    // Prevent context menu from popping up when long pressing Si on mobile
    dom.addEventListener('contextmenu', (e) => {
        if (isBuilderMode) e.preventDefault();
    });

    const resetBtn = document.getElementById('btn-reset-builder');
    resetBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    resetBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isBuilderMode) return;
        customNodes = [{ p: new THREE.Vector3(0,0,0), r: 0 }];
        rebuildCustomStructure();
    });
}

function onWindowResize() {
    const container = document.getElementById('canvas-container');
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
    if (controls.handleResize) controls.handleResize();
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

window.onload = init;
