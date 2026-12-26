import type { Project } from '../types';

export const projects: Project[] = [
  {
    id: 'proj-linux-hardening',
    title: 'Hardening a Linux Server',
    domain: 4,
    alsoCovers: [1, 2],
    summary:
      'Take a fresh Ubuntu or Debian virtual machine from default install to a documented, hardened baseline. You measure the starting state, apply layered controls, then prove each one with command output.',
    deliverable:
      'A one-page hardening checklist for your VM plus a before/after evidence pack: Lynis hardening index, listening ports, effective SSH settings, firewall status and audit rule output.',
    estimatedMinutes: 120,
    relatedLabs: ['lab-chmod-perms', 'lab-ssh-netstat', 'lab-iptables-host'],
    steps: [
      {
        id: 's1',
        title: 'Snapshot the VM and record a baseline',
        instructions: [
          'Use a VM that you own and take a hypervisor snapshot first, so every change can be rolled back.',
          'Record the starting state before you change anything: listening ports, enabled services and a Lynis audit score.',
          'A baseline is what lets you prove improvement later, and it is the same idea as a secure baseline in the exam objectives: establish, deploy, maintain.',
        ],
        example: `# Run on your own Ubuntu/Debian VM
sudo apt update && sudo apt install -y lynis
sudo lynis audit system | tee ~/lynis-before.txt
grep -i "hardening index" ~/lynis-before.txt

# What is listening, and which process owns each socket?
sudo ss -tulpn | tee ~/ports-before.txt

# Which services start at boot?
systemctl list-unit-files --type=service --state=enabled | tee ~/services-before.txt`,
        checklist: [
          { id: 's1-c1', text: 'A VM snapshot named "pre-hardening" exists in the hypervisor' },
          { id: 's1-c2', text: 'lynis-before.txt is saved and the starting hardening index is written down' },
          { id: 's1-c3', text: 'ports-before.txt lists every listening TCP and UDP socket with its owning process' },
        ],
      },
      {
        id: 's2',
        title: 'Patch the system and automate security updates',
        instructions: [
          'Apply all pending updates, then enable unattended-upgrades so security patches install without waiting for a person.',
          'Patching closes known vulnerabilities, which are the ones attackers scan for first.',
          'Run a dry run so you have evidence that the automation actually works.',
        ],
        example: `sudo apt update && sudo apt full-upgrade -y

sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades

# Expect both values to be "1"
cat /etc/apt/apt.conf.d/20auto-upgrades
#   APT::Periodic::Update-Package-Lists "1";
#   APT::Periodic::Unattended-Upgrade "1";

# Prove it works without changing anything
sudo unattended-upgrade --dry-run --debug`,
        checklist: [
          { id: 's2-c1', text: 'apt list --upgradable shows no pending packages after the upgrade' },
          { id: 's2-c2', text: '20auto-upgrades shows both periodic settings set to "1"' },
          { id: 's2-c3', text: 'The unattended-upgrade dry run completes without errors' },
        ],
      },
      {
        id: 's3',
        title: 'Harden SSH: keys only, no root login',
        instructions: [
          'Create a key pair on your workstation, copy the public key to a non-root sudo user, and confirm key login works before you disable passwords.',
          'Put your settings in a drop-in file. sshd uses the first value it reads for each directive, so a low-numbered file wins over later ones such as 50-cloud-init.conf.',
          'Validate the syntax, reload the service, and keep your current session open while you test a new one so you cannot lock yourself out.',
        ],
        example: `# On your workstation
ssh-keygen -t ed25519 -C "lab-admin"
ssh-copy-id labadmin@VM_IP

# On the VM: /etc/ssh/sshd_config.d/10-hardening.conf
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
AllowUsers labadmin

# Validate, reload, then confirm the EFFECTIVE settings
sudo sshd -t
sudo systemctl reload ssh
sudo sshd -T | grep -Ei "permitrootlogin|passwordauthentication|maxauthtries|allowusers"`,
        checklist: [
          { id: 's3-c1', text: 'Key-based login as the non-root user works from a second terminal' },
          { id: 's3-c2', text: 'Root SSH login is disabled and confirmed with sshd -T' },
          { id: 's3-c3', text: 'sshd -T reports passwordauthentication no' },
          { id: 's3-c4', text: 'A password-only attempt (ssh -o PubkeyAuthentication=no) is refused' },
        ],
      },
      {
        id: 's4',
        title: 'Enable a default-deny host firewall',
        instructions: [
          'Set ufw to deny all inbound traffic by default and allow outbound, then add only the services this server must offer.',
          'Add the SSH rule before you enable the firewall, and use limit so repeated connection attempts from one address are throttled.',
          'This is the implicit deny principle on a single host: anything you did not explicitly allow is dropped.',
        ],
        example: `sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw limit OpenSSH          # allow 22/tcp with rate limiting
# Only if this VM really serves web traffic:
# sudo ufw allow 443/tcp
sudo ufw logging on
sudo ufw enable
sudo ufw status verbose`,
        checklist: [
          { id: 's4-c1', text: 'ufw status verbose shows "Default: deny (incoming), allow (outgoing)"' },
          { id: 's4-c2', text: 'Every allow rule in the list maps to a service you can name and justify' },
          { id: 's4-c3', text: 'An nmap scan of the VM from your own host shows only the allowed ports as open' },
        ],
      },
      {
        id: 's5',
        title: 'Reduce attack surface: services and permissions',
        instructions: [
          'Compare the enabled services with what the server is for, and disable anything it does not need.',
          'Search for world-writable files and SUID binaries, and check permissions on sensitive files so that only the owner or root can read secrets.',
          'Fewer services and tighter permissions mean fewer ways in and less damage if an account is compromised. That is least privilege applied to the operating system.',
        ],
        example: `# Disable a service you do not need (example only: check first)
sudo systemctl disable --now avahi-daemon

# World-writable files and SUID binaries on this filesystem
sudo find / -xdev -type f -perm -0002 2>/dev/null
sudo find / -xdev -type f -perm -4000 2>/dev/null | tee ~/suid-list.txt

# Sensitive file permissions (Ubuntu default for shadow is 640 root:shadow)
stat -c "%a %U:%G %n" /etc/passwd /etc/shadow ~/.ssh ~/.ssh/authorized_keys
chmod 700 ~/.ssh
chmod 600 ~/.ssh/authorized_keys`,
        checklist: [
          { id: 's5-c1', text: 'Each service still enabled has a written reason in your checklist' },
          { id: 's5-c2', text: 'No unexpected world-writable files remain outside temporary directories' },
          { id: 's5-c3', text: '~/.ssh is mode 700 and authorized_keys is mode 600, confirmed with stat' },
        ],
      },
      {
        id: 's6',
        title: 'Add audit logging and capture the after state',
        instructions: [
          'Install auditd and watch the files that control identity and privilege, so changes to them leave a record.',
          'Trigger a harmless test event and find it in the audit log to prove the detective control works.',
          'Re-run Lynis and the port listing, then put the before and after numbers side by side in your checklist document.',
        ],
        example: `sudo apt install -y auditd

# /etc/audit/rules.d/hardening.rules
-w /etc/passwd -p wa -k identity
-w /etc/shadow -p wa -k identity
-w /etc/sudoers -p wa -k privilege
-w /etc/ssh/sshd_config -p wa -k sshd

sudo augenrules --load
sudo auditctl -l

# Generate a test event, then find it
sudo touch /etc/passwd
sudo ausearch -k identity --start recent

# After state
sudo lynis audit system | tee ~/lynis-after.txt
sudo ss -tulpn | tee ~/ports-after.txt`,
        checklist: [
          { id: 's6-c1', text: 'auditctl -l lists the identity, privilege and sshd watch rules' },
          { id: 's6-c2', text: 'ausearch -k identity returns the test event you generated' },
          { id: 's6-c3', text: 'The Lynis hardening index after is higher than before, and both numbers are in your document' },
          { id: 's6-c4', text: 'The checklist names each control, the command that proves it and the date verified' },
        ],
      },
    ],
    verification: [
      {
        id: 'v1',
        prompt:
          'You set PasswordAuthentication no and require SSH keys. Which attack does this change most directly defeat?',
        options: [
          'An on-path attacker reading the encrypted session',
          'Online password brute-force and password spraying against SSH',
          'Exploitation of an unpatched kernel vulnerability',
          'A malicious insider who already holds a valid private key',
        ],
        answer: 1,
        explanation:
          'With passwords disabled there is nothing for a guessing attack to guess. SSH already encrypts the session, so the on-path option describes a problem this setting does not address.',
      },
      {
        id: 'v2',
        prompt:
          'The ufw policy is "deny incoming" and the only rule allows 22/tcp. A packet arrives for 3306/tcp. What happens, and what is the principle called?',
        options: [
          'It is allowed, because no rule explicitly denies port 3306',
          'It is allowed, because outbound traffic is permitted by default',
          'It is logged and then forwarded to the SSH service',
          'It is dropped by the default policy, which is implicit deny',
        ],
        answer: 3,
        explanation:
          'Traffic that matches no allow rule falls through to the default deny policy. You do not need a specific deny rule for each port, which is the misunderstanding behind the first option.',
      },
      {
        id: 'v3',
        prompt:
          'The auditd watch rules you added on /etc/passwd and /etc/shadow are best described as which control type?',
        options: [
          'Detective',
          'Preventive',
          'Compensating',
          'Deterrent',
        ],
        answer: 0,
        explanation:
          'Audit rules record that a change happened. They do not stop it, so they are detective. A preventive control would be the file permissions that block the write in the first place.',
      },
      {
        id: 'v4',
        prompt:
          'A private key file is set to mode 600. What access does that grant?',
        options: [
          'Read, write and execute for the owner only',
          'Read and write for the owner, read for the group',
          'Read and write for the owner, nothing for group or others',
          'Read for everyone, write for the owner',
        ],
        answer: 2,
        explanation:
          'Each digit is read (4) + write (2) + execute (1), so 6 is read and write, and the two zeros give group and others nothing. Mode 700 would add execute for the owner, and 640 would add group read.',
      },
      {
        id: 'v5',
        prompt:
          'Why record a Lynis score and port list before making any changes?',
        options: [
          'Lynis must run once before it can apply fixes automatically',
          'It establishes a baseline, so later scans can show improvement and detect drift',
          'The first scan disables insecure services by default',
          'A baseline is only required for systems that process payment cards',
        ],
        answer: 1,
        explanation:
          'A baseline is the known reference state you compare against to prove hardening worked and to spot configuration drift later. Lynis is an auditing tool: it reports and suggests, it does not change the system.',
      },
    ],
  },
  {
    id: 'proj-homelab-firewall',
    title: 'Building a Home-Lab Firewall Policy',
    domain: 3,
    alsoCovers: [4],
    summary:
      'Design a segmented home-lab network and turn plain-language policy into an ordered firewall rule table. You implement it on your own lab firewall or as an nftables ruleset on a VM, then test it with real packets.',
    deliverable:
      'A network zone diagram, a documented rule table (order, source, destination, port, action, justification) and a test log showing each rule and the default deny behaving as designed.',
    estimatedMinutes: 150,
    relatedLabs: ['lab-fw-first-match', 'lab-fw-dmz', 'lab-iptables-host'],
    steps: [
      {
        id: 's1',
        title: 'Inventory devices and define security zones',
        instructions: [
          'List every device on your own network and group them by trust level and purpose: trusted computers, IoT devices, guests, and anything exposed to the internet.',
          'Give each group its own zone and subnet. Segmentation limits lateral movement, so a compromised smart plug cannot reach your laptop.',
          'Draw the zones as boxes around the firewall, because the firewall is where traffic between zones is inspected.',
        ],
        example: `Zone     Subnet             Trust    Example devices
WAN      (ISP)              None     Internet
LAN      192.168.10.0/24    High     Laptop, desktop, NAS
IOT      192.168.20.0/24    Low      Smart TV, cameras, plugs
DMZ      192.168.30.0/24    Medium   Lab web server 192.168.30.10
GUEST    192.168.40.0/24    Low      Visitor phones`,
        checklist: [
          { id: 's1-c1', text: 'Every device you own is assigned to exactly one zone' },
          { id: 's1-c2', text: 'Each zone has a subnet and a trust level written down' },
          { id: 's1-c3', text: 'A diagram shows all zones connected through the firewall' },
        ],
      },
      {
        id: 's2',
        title: 'Write the policy in plain language',
        instructions: [
          'Before touching any firewall, write one sentence per allowed flow: who may talk to whom, on which service, and why.',
          'Start from deny everything, then list only what is needed. This is least privilege applied to network traffic.',
          'A zone-to-zone matrix makes gaps obvious and becomes the justification column in your rule table.',
        ],
        example: `From \\ To   WAN            LAN        IOT        DMZ
LAN         Allow all      n/a        Deny       Allow 22, 443
IOT         Allow 80/443,  Deny       n/a        Deny
            NTP 123
DMZ         Allow 80/443   Deny       Deny       n/a
            (updates)
GUEST       Allow 80/443   Deny       Deny       Deny
WAN         n/a            Deny       Deny       Allow 443 to
                                                 192.168.30.10 only`,
        checklist: [
          { id: 's2-c1', text: 'Every cell in the zone matrix is filled in with Allow (and ports) or Deny' },
          { id: 's2-c2', text: 'Each allowed flow has a one-sentence business reason' },
          { id: 's2-c3', text: 'No flow is allowed from a lower-trust zone into the LAN' },
        ],
      },
      {
        id: 's3',
        title: 'Translate the policy into an ordered rule table',
        instructions: [
          'Turn each allowed flow into a rule with source, destination, protocol, port and action. Be as specific as the policy allows.',
          'Order matters because the firewall stops at the first rule that matches. Put specific rules above general ones, or a broad rule will shadow them.',
          'End with an explicit deny-all rule that logs. The implicit deny would drop the traffic anyway, but the explicit rule gives you a log entry to review.',
        ],
        example: `#  Source            Destination       Proto  Port     Action  Justification
1  LAN net           IOT net           any    any      DENY    Keep admin PCs off IoT devices
2  LAN net           DMZ net           tcp    22,443   ALLOW   Admin and test the lab web server
3  LAN net           any               any    any      ALLOW   Trusted users to internet
4  IOT net           LAN net           any    any      DENY    Block lateral movement, log it
5  IOT net           any               tcp    80,443   ALLOW   Vendor cloud and updates
6  IOT net           any               udp    123      ALLOW   Time sync
7  any (WAN)         192.168.30.10     tcp    443      ALLOW   Public HTTPS to lab server
8  DMZ net           LAN net           any    any      DENY    A breached DMZ host must not reach LAN
9  any               any               any    any      DENY    Explicit default deny with logging

Note: rule 1 must sit above rule 3. If rule 3 came first,
LAN to IOT traffic would match "LAN to any" and be allowed.`,
        checklist: [
          { id: 's3-c1', text: 'Every rule has source, destination, protocol, port, action and justification' },
          { id: 's3-c2', text: 'No specific rule is shadowed by a broader rule above it' },
          { id: 's3-c3', text: 'The last rule is an explicit deny-all with logging enabled' },
        ],
      },
      {
        id: 's4',
        title: 'Implement the rules on your lab firewall',
        instructions: [
          'Apply the table to equipment you own: a pfSense or OPNsense firewall, or an nftables ruleset on a Linux VM acting as the router.',
          'On pfSense and OPNsense, rules are evaluated on the interface where traffic enters, top down, and the first match wins. Anything unmatched is blocked by default.',
          'With nftables, set the forward chain policy to drop and allow return traffic with connection tracking, so replies to permitted connections are not blocked. Check the file for syntax errors before loading it.',
        ],
        example: `# /etc/nftables.conf (router VM with interfaces wan0, lan0, iot0, dmz0)
table inet filter {
  chain forward {
    type filter hook forward priority 0; policy drop;

    ct state established,related accept
    ct state invalid drop

    iifname "lan0" oifname "iot0" drop
    iifname "lan0" oifname "dmz0" tcp dport { 22, 443 } accept
    iifname "lan0" oifname "wan0" accept

    iifname "iot0" oifname "wan0" tcp dport { 80, 443 } accept
    iifname "iot0" oifname "wan0" udp dport 123 accept

    iifname "wan0" oifname "dmz0" ip daddr 192.168.30.10 tcp dport 443 accept

    log prefix "fwd-drop: " counter drop
  }
}

# Check syntax, load, then review
sudo nft -c -f /etc/nftables.conf
sudo nft -f /etc/nftables.conf
sudo nft list ruleset`,
        checklist: [
          { id: 's4-c1', text: 'The running ruleset matches the rule table line for line' },
          { id: 's4-c2', text: 'The default policy for forwarded traffic is drop (or block on pfSense/OPNsense)' },
          { id: 's4-c3', text: 'Established and related return traffic is permitted by a stateful rule' },
        ],
      },
      {
        id: 's5',
        title: 'Test every rule with real traffic',
        instructions: [
          'For each rule, generate one packet that should match it and record the result. Test the denies as carefully as the allows.',
          'Run the tests only between your own devices and zones.',
          'A rule that has never been tested is an assumption. The test log is the evidence that your policy and your implementation agree.',
        ],
        example: `Test  From            To                    Command                         Expected  Actual
T1    LAN laptop      192.168.30.10:443     curl -kI https://192.168.30.10  ALLOW     ALLOW
T2    IOT device      192.168.10.5:445      nc -zv -w 3 192.168.10.5 445    DENY      DENY (timeout)
T3    IOT device      internet:443          curl -I https://example.com     ALLOW     ALLOW
T4    DMZ server      192.168.10.5:22       nc -zv -w 3 192.168.10.5 22     DENY      DENY (timeout)
T5    IOT device      internet:25           nc -zv -w 3 example.com 25      DENY      DENY (default rule)

# Watch drops while testing (nftables log prefix from step 4)
sudo journalctl -k -f | grep "fwd-drop"`,
        checklist: [
          { id: 's5-c1', text: 'Every rule in the table has at least one recorded test with expected and actual results' },
          { id: 's5-c2', text: 'At least one test proves the default deny blocks traffic that no rule mentions' },
          { id: 's5-c3', text: 'Denied test packets appear in the firewall log' },
        ],
      },
      {
        id: 's6',
        title: 'Document, back up and schedule a review',
        instructions: [
          'Export or copy the firewall configuration and store it with your rule table and test log, so you can restore a known good state.',
          'Add a short change log: date, what changed, why, and how to back it out. Firewall rules tend to grow and never shrink unless someone reviews them.',
          'Set a recurring review date to remove rules that are no longer needed.',
        ],
        example: `Date        Change                            Reason                    Backout
2026-01-10  Added rule 7 (WAN to DMZ 443)     Publish lab web server    Disable rule 7
2026-01-24  Removed GUEST to WAN port 8080    No longer used            Re-add from backup config-2026-01-10

Next rule review due: 2026-04-10`,
        checklist: [
          { id: 's6-c1', text: 'A dated backup of the firewall configuration is stored off the firewall' },
          { id: 's6-c2', text: 'The change log has an entry with reason and backout for every change made' },
          { id: 's6-c3', text: 'A rule review date is on your calendar' },
        ],
      },
    ],
    verification: [
      {
        id: 'v1',
        prompt:
          'Rule 1 is "ALLOW LAN to any, any port". Rule 2 is "DENY LAN to IOT, any port". A LAN laptop connects to an IoT camera. What happens?',
        options: [
          'Denied, because deny rules always take priority over allow rules',
          'Denied, because the most specific rule wins',
          'Allowed, because rule 1 matches first and evaluation stops',
          'Dropped by the implicit deny at the end of the list',
        ],
        answer: 2,
        explanation:
          'Firewall rules are evaluated top down and the first match wins, so the broad allow shadows the deny beneath it. Firewalls do not rank rules by specificity or by action, which is why order must be designed.',
      },
      {
        id: 'v2',
        prompt:
          'Your rule table has no rule mentioning traffic from GUEST to DMZ. A guest phone tries to reach the lab web server directly. What is the result?',
        options: [
          'Blocked by implicit deny, because no rule allows it',
          'Allowed, because nothing explicitly blocks it',
          'Allowed, because both zones are inside the firewall',
          'Blocked only if the DMZ server runs its own host firewall',
        ],
        answer: 0,
        explanation:
          'Any traffic that matches no allow rule is dropped by the default deny at the end of the rule base. The belief that traffic passes unless blocked describes a default-allow design, which is the opposite of how a firewall should be configured.',
      },
      {
        id: 'v3',
        prompt:
          'Why place the internet-facing lab web server in a DMZ (screened subnet) rather than on the LAN?',
        options: [
          'Servers in a DMZ do not need patching',
          'A DMZ encrypts all traffic to the server',
          'It makes the server faster to reach from the internet',
          'If the server is compromised, the firewall still stands between it and the trusted LAN',
        ],
        answer: 3,
        explanation:
          'A screened subnet isolates public-facing hosts so that a breach there does not give direct access to internal systems. It provides no encryption and does not replace patching.',
      },
      {
        id: 'v4',
        prompt:
          'The ruleset allows "established,related" connection states near the top. What does this make the firewall?',
        options: [
          'A proxy that terminates and re-creates each connection',
          'A stateful firewall that tracks connections and permits their return traffic',
          'A stateless packet filter that evaluates each packet in isolation',
          'A web application firewall inspecting HTTP content',
        ],
        answer: 1,
        explanation:
          'Stateful inspection keeps a connection table, so replies to permitted outbound sessions are allowed without a separate inbound rule. A stateless filter would need explicit rules in both directions.',
      },
      {
        id: 'v5',
        prompt:
          'You add an explicit "deny any any" rule with logging at the bottom, even though implicit deny already exists. What is the main benefit?',
        options: [
          'It is required before any allow rule can take effect',
          'It blocks traffic that the implicit deny would have allowed',
          'It records dropped traffic, giving visibility for troubleshooting and detection',
          'It makes the rules above it evaluate faster',
        ],
        answer: 2,
        explanation:
          'The traffic would be dropped either way. The explicit rule exists so the drops are logged and reviewable. It does not block anything extra, because implicit deny already covers everything unmatched.',
      },
    ],
  },
  {
    id: 'proj-phishing-playbook',
    title: 'Phishing Header Analysis Playbook',
    domain: 2,
    alsoCovers: [4],
    summary:
      'Learn to read raw email headers the way an analyst does, then turn the method into a repeatable one-page playbook. You work only with messages from your own mailbox and DNS records you are entitled to query.',
    deliverable:
      'A one-page phishing triage playbook (decision steps, verdict criteria, response actions) plus two worked header analyses with defanged indicators of compromise.',
    estimatedMinutes: 90,
    relatedLabs: ['lab-phish-headers', 'lab-dig-openssl'],
    steps: [
      {
        id: 's1',
        title: 'Collect sample headers safely',
        instructions: [
          'From your own mailbox, pick one legitimate message and one spam or phishing message, and view the raw source ("Show original" or "View message source").',
          'Copy only the headers into a text file. Do not click links, open attachments or reply, because analysis should never trigger the payload.',
          'Remove your own address and any personal details from the copy you keep for your portfolio.',
        ],
        example: `Headers to capture for each sample:
  From:
  Reply-To:
  Return-Path:
  Subject:
  Date:
  Message-ID:
  Received:               (every one, in order)
  Authentication-Results:
  Received-SPF:
  DKIM-Signature:`,
        checklist: [
          { id: 's1-c1', text: 'Raw headers from one legitimate and one suspicious message are saved as text files' },
          { id: 's1-c2', text: 'No link or attachment in the suspicious message was opened' },
          { id: 's1-c3', text: 'Personal addresses are redacted from the saved copies' },
        ],
      },
      {
        id: 's2',
        title: 'Compare the identity headers',
        instructions: [
          'Line up the display name, the From address, the Reply-To address and the Return-Path (the envelope sender).',
          'A mismatch is a classic sign of spoofing: the From shows a trusted brand, while Reply-To sends your answer to an attacker mailbox.',
          'Look closely at the domain spelling for lookalikes such as swapped letters or an extra word.',
        ],
        example: `Field          Value                                   Note
Display name   "Payroll Department"                    Claims to be internal
From           payroll@examp1e-corp.com                Digit 1 in place of letter l
Reply-To       payroll.team@freemail.example           Different domain from From
Return-Path    bounce@mailer.bulk-sender.example       Third domain again
Verdict        From, Reply-To and Return-Path disagree: suspicious`,
        checklist: [
          { id: 's2-c1', text: 'From, Reply-To and Return-Path domains are listed side by side for both samples' },
          { id: 's2-c2', text: 'Any mismatch or lookalike domain is noted with the exact characters that differ' },
        ],
      },
      {
        id: 's3',
        title: 'Trace the Received chain',
        instructions: [
          'Read the Received headers from the bottom up. Each mail server adds its line at the top, so the lowest one is the earliest hop.',
          'Record the first external sending host and IP address, and check that timestamps move forward in a sensible way.',
          'Trust the hops added by your own mail provider most. Lines below those were supplied by the sender side and can be forged.',
        ],
        example: `Hop  From (claimed)              By                     Time (UTC)   Note
1    unknown [203.0.113.45]      mail.bulk-sender.example   09:14:02     Origin: not the brand's network
2    mail.bulk-sender.example    mx1.yourprovider.example   09:14:05     First hop you can trust
3    mx1.yourprovider.example    inbox.yourprovider.example 09:14:06     Internal delivery

(203.0.113.0/24 is a documentation range used here as a sample.)`,
        checklist: [
          { id: 's3-c1', text: 'Each Received hop is listed in true chronological order (bottom header first)' },
          { id: 's3-c2', text: 'The originating IP address and host are identified' },
          { id: 's3-c3', text: 'The first hop added by your own provider is marked as the trust boundary' },
        ],
      },
      {
        id: 's4',
        title: 'Read SPF, DKIM and DMARC results',
        instructions: [
          'Find the Authentication-Results header added by your provider and note the result for each of the three checks.',
          'SPF asks whether the sending IP is authorized for the envelope sender domain. DKIM asks whether a signature from the signing domain (d=) verifies. DMARC asks whether a passing SPF or DKIM result aligns with the visible From domain, and tells the receiver what to do if not.',
          'Note the domain each check was performed against. A message can pass SPF for an attacker-owned domain and still fail DMARC for the brand shown in From.',
        ],
        example: `Authentication-Results: mx1.yourprovider.example;
  spf=pass smtp.mailfrom=bulk-sender.example;
  dkim=none;
  dmarc=fail (p=reject) header.from=example-corp.com

Reading it:
  SPF   pass, but for bulk-sender.example (the envelope domain), not the From domain
  DKIM  none: no signature at all
  DMARC fail: neither SPF nor DKIM aligned with header.from
  Result: the visible From domain is spoofed`,
        checklist: [
          { id: 's4-c1', text: 'SPF, DKIM and DMARC results are recorded for both samples, with the domain each was checked against' },
          { id: 's4-c2', text: 'You can state in one sentence why the suspicious sample passed or failed DMARC' },
          { id: 's4-c3', text: 'The legitimate sample shows an aligned pass for comparison' },
        ],
      },
      {
        id: 's5',
        title: 'Verify the published DNS records',
        instructions: [
          'Use dig to look up the SPF and DMARC records for the domain in the From header, and the DKIM public key if the message names a selector (s=).',
          'These are public DNS lookups, which are passive and safe. They show what the real domain owner authorizes.',
          'Compare the sending IP from step 3 with the SPF record, and note the DMARC policy: none, quarantine or reject.',
        ],
        example: `# SPF: a TXT record at the domain itself
dig +short TXT example.com
#   "v=spf1 include:_spf.mailhost.example -all"

# DMARC: a TXT record at _dmarc.<domain>
dig +short TXT _dmarc.example.com
#   "v=DMARC1; p=reject; rua=mailto:dmarc-reports@example.com"

# DKIM: a TXT record at <selector>._domainkey.<domain>
dig +short TXT selector1._domainkey.example.com
#   "v=DKIM1; k=rsa; p=MIIBIjANBgkq..."

# Mail servers for the domain
dig +short MX example.com`,
        checklist: [
          { id: 's5-c1', text: 'The SPF record for the From domain is captured and its ending (-all or ~all) is noted' },
          { id: 's5-c2', text: 'The DMARC policy value (p=) for the From domain is recorded' },
          { id: 's5-c3', text: 'You have stated whether the originating IP is covered by the SPF record' },
        ],
      },
      {
        id: 's6',
        title: 'Write the one-page playbook',
        instructions: [
          'Turn your method into numbered triage steps anyone on a help desk could follow, with clear criteria for each verdict: benign, suspicious or malicious.',
          'List indicators of compromise in defanged form so nobody can click them by accident.',
          'Finish with response actions in order: report, block, remove from mailboxes, reset credentials if anyone clicked, and record lessons for awareness training.',
        ],
        example: `PHISHING TRIAGE PLAYBOOK (v1)
1. Get raw headers. Do not open links or attachments.
2. Compare From, Reply-To, Return-Path. Mismatch = +1 suspicion.
3. Read Received bottom-up. Note origin IP and host.
4. Read Authentication-Results. DMARC fail on a brand domain = +2.
5. Check lure: urgency, credential request, payment change = +1 each.
6. Verdict: 0 benign | 1-2 suspicious (escalate) | 3+ malicious.

IOCs (defanged)
  Sender   payroll@examp1e-corp[.]com
  Reply-To payroll.team@freemail[.]example
  IP       203[.]0[.]113[.]45
  URL      hxxps://login.examp1e-corp[.]com/verify

Response
  a. Report to the security mailbox and the mail provider.
  b. Block sender domain and URL at the mail gateway and DNS filter.
  c. Search for and remove the same message from other mailboxes.
  d. If anyone clicked or entered credentials: reset password, revoke sessions, review sign-in logs.
  e. Add the example to awareness training.`,
        checklist: [
          { id: 's6-c1', text: 'The playbook fits on one page and has numbered triage steps' },
          { id: 's6-c2', text: 'Verdict criteria are explicit enough that two people would reach the same verdict' },
          { id: 's6-c3', text: 'All IOCs are defanged (hxxp, [.]) and response actions are listed in order' },
          { id: 's6-c4', text: 'Both worked analyses are attached as evidence' },
        ],
      },
    ],
    verification: [
      {
        id: 'v1',
        prompt: 'What does SPF actually verify?',
        options: [
          'That the message body was not altered in transit',
          'That the display name matches the sender address',
          'That the attachment is free of malware',
          'That the sending server IP is authorized to send for the envelope sender domain',
        ],
        answer: 3,
        explanation:
          'SPF is a DNS TXT record listing the hosts allowed to send mail for a domain, checked against the envelope sender. Proving the content was not altered is the job of the DKIM signature.',
      },
      {
        id: 'v2',
        prompt:
          'An email shows From: ceo@example-corp.com and Reply-To: ceo.office@freemail.example. Authentication passes for the sending service. What is the most likely intent?',
        options: [
          'Replies are diverted to an attacker-controlled mailbox while the message looks internal',
          'The CEO is using a mailing list that rewrites headers',
          'The message was encrypted with S/MIME',
          'The mail server is misconfigured and will bounce replies',
        ],
        answer: 0,
        explanation:
          'A Reply-To on an unrelated domain quietly redirects the conversation to the attacker, a common business email compromise technique. A passing authentication result only means the sending service was permitted to send, not that the sender is honest.',
      },
      {
        id: 'v3',
        prompt:
          'Authentication-Results shows spf=pass for bulk-sender.example, dkim=none, and dmarc=fail for header.from=example-corp.com. Why did DMARC fail when SPF passed?',
        options: [
          'DMARC always fails when DKIM is missing',
          'SPF passed for a domain that does not align with the visible From domain',
          'The DMARC record was set to p=none',
          'The Received headers were out of order',
        ],
        answer: 1,
        explanation:
          'DMARC requires SPF or DKIM to pass and to align with the From domain. Here SPF passed only for the attacker envelope domain. DKIM is not mandatory: an aligned SPF pass alone would have satisfied DMARC.',
      },
      {
        id: 'v4',
        prompt:
          'A domain owner wants receiving servers to refuse mail that fails authentication and alignment. Which record expresses that?',
        options: [
          'An MX record with the lowest priority value',
          'An SPF record ending in ~all',
          'A DMARC record with p=reject',
          'A DKIM record with a 2048-bit key',
        ],
        answer: 2,
        explanation:
          'DMARC publishes the policy receivers should apply on failure: none, quarantine or reject. An SPF ~all is a soft fail hint for SPF only and does not cover the visible From address.',
      },
      {
        id: 'v5',
        prompt: 'Why are Received headers read from the bottom up?',
        options: [
          'Mail clients sort headers alphabetically',
          'The bottom header is always added by the recipient provider',
          'Only the last Received header is digitally signed',
          'Each server prepends its own header, so the lowest one is the earliest hop',
        ],
        answer: 3,
        explanation:
          'Every relay adds its Received line above the existing ones, so the origin is at the bottom and final delivery at the top. The recipient provider lines are therefore the top ones, and they are the most trustworthy.',
      },
    ],
  },
  {
    id: 'proj-ir-tabletop',
    title: 'Incident Response Tabletop',
    domain: 4,
    alsoCovers: [5],
    summary:
      'Plan and run a discussion-based ransomware exercise for a fictional company, working through timed injects that follow the SY0-701 incident response process. You can run it solo, or with friends playing the roles.',
    deliverable:
      'A tabletop after-action report: scenario and roles, a timeline of injects with the decisions taken in each phase, gaps found, and a prioritized improvement plan with owners.',
    estimatedMinutes: 120,
    relatedLabs: ['lab-siem-triage', 'lab-grep-bruteforce'],
    steps: [
      {
        id: 's1',
        title: 'Preparation: scenario, roles and ground rules',
        instructions: [
          'Define the fictional organization, its critical systems, and who plays each role. Preparation is the first phase of the process, and it is everything you set up before an incident happens.',
          'Write a short contact and escalation list and note where backups and logs live, because those are the first things responders ask for.',
          'State the ground rules: this is a discussion only, nothing is touched on real systems, and the aim is to find gaps in the plan.',
        ],
        example: `Organization  Northwind Dental Group (fictional), 40 staff, 2 clinics
Crown jewels  Patient records server, scheduling app, billing
Backups       Nightly to NAS, weekly offline copy (last tested: unknown)

Role                 Played by    Responsibility
Incident lead        ________     Runs the response, makes decisions
IT / technical lead  ________     Containment, eradication, recovery
Communications       ________     Staff, patients, media
Management / legal   ________     Notification duties, approvals, insurer
Scribe               ________     Timestamped log of every decision

Process to follow: Preparation > Detection > Analysis > Containment >
                   Eradication > Recovery > Lessons learned`,
        checklist: [
          { id: 's1-c1', text: 'The scenario sheet names the organization, critical systems and backup arrangements' },
          { id: 's1-c2', text: 'Every role has a named player (or is assigned to you) and a scribe is appointed' },
          { id: 's1-c3', text: 'A contact and escalation list exists, including an out-of-band channel if email is down' },
        ],
      },
      {
        id: 's2',
        title: 'Detection: deliver the first injects',
        instructions: [
          'Read the first injects aloud and ask what the team sees and who needs to be told. Detection is about noticing indicators and reporting them through the right channel.',
          'Have the scribe note the time of each inject and each decision. The log is the raw material for the after-action report.',
          'Resist jumping straight to fixes. At this point the team does not yet know what it is dealing with.',
        ],
        example: `Inject 1 (T+0 min)
  Monday 07:40. A receptionist reports that files on the shared drive
  will not open and now end in ".locked".

Inject 2 (T+10 min)
  The EDR console shows an alert on workstation FRONT-03:
  "mass file rename, shadow copies deleted". A text file named
  READ_ME_RESTORE.txt appears in every shared folder.

Discussion
  - Is this an event or an incident? Who declares it?
  - Who is notified first, and how, if email may be compromised?
  - What do we tell staff to do with their computers right now?`,
        checklist: [
          { id: 's2-c1', text: 'The time an incident was declared, and by whom, is recorded' },
          { id: 's2-c2', text: 'The notification order used is written in the log' },
          { id: 's2-c3', text: 'Instructions given to staff are captured word for word' },
        ],
      },
      {
        id: 's3',
        title: 'Analysis: scope and severity',
        instructions: [
          'Use the next injects to work out what happened: which systems are affected, how the attacker got in, and whether data left the network.',
          'Decide which evidence to preserve and in what order. Memory and running processes are lost on power-off, so capture volatile data before disk images.',
          'Assign a severity and start a chain of custody record for anything collected, in case it is needed for legal or insurance purposes.',
        ],
        example: `Inject 3 (T+20 min)
  SIEM search shows FRONT-03 opened an invoice attachment on Friday
  16:52, followed by a PowerShell download. Since Sunday 23:10 the
  same account has logged in to the file server and the backup NAS.

Inject 4 (T+30 min)
  Firewall logs show 38 GB uploaded to an unknown cloud storage
  address on Sunday night.

Discussion
  - Initial vector? (phishing attachment)  Scope? (FRONT-03, file server, NAS)
  - Is this now also a data breach? What changes if so?
  - Evidence to collect, most volatile first:
      1. Memory of FRONT-03   2. Network connections and logs
      3. Disk image           4. Backups and archived logs
  - Chain of custody: item, collected by, date/time, hash, handed to`,
        checklist: [
          { id: 's3-c1', text: 'The affected systems, initial vector and suspected data exposure are documented' },
          { id: 's3-c2', text: 'An evidence collection order is written down with the most volatile source first' },
          { id: 's3-c3', text: 'A chain of custody template has at least one sample entry filled in' },
        ],
      },
      {
        id: 's4',
        title: 'Containment: stop the spread',
        instructions: [
          'Decide how to limit the damage without destroying evidence: isolate affected hosts from the network, disable the compromised account, and protect the remaining backups.',
          'Discuss the trade-offs. Isolating the file server stops encryption spreading but halts both clinics.',
          'Containment comes before eradication. Wiping machines first would lose evidence and might leave the attacker active elsewhere.',
        ],
        example: `Inject 5 (T+40 min)
  Two more workstations at the second clinic begin showing ".locked"
  files. The ransom note demands payment within 72 hours and threatens
  to publish patient data.

Decision table
  Action                               Decision  Owner      Time
  Isolate FRONT-03 (network, not power) ______    IT lead    ____
  Isolate file server and NAS           ______    IT lead    ____
  Disable compromised account           ______    IT lead    ____
  Block upload address at firewall      ______    IT lead    ____
  Disconnect site-to-site link          ______    Inc. lead  ____
  Contact cyber insurer / legal         ______    Mgmt       ____`,
        checklist: [
          { id: 's4-c1', text: 'Each containment action has a decision, owner and timestamp' },
          { id: 's4-c2', text: 'The team has stated why hosts are isolated from the network rather than powered off' },
          { id: 's4-c3', text: 'The business impact of each containment choice is noted' },
        ],
      },
      {
        id: 's5',
        title: 'Eradication and recovery',
        instructions: [
          'Eradication removes the cause: rebuild or reimage infected systems, remove persistence, patch the weakness, and reset credentials that may be exposed.',
          'Recovery returns systems to service in priority order from clean backups, with extra monitoring in case the attacker returns.',
          'Use the inject to test an assumption: are the backups usable, and how much data is lost between the last good backup and the attack?',
        ],
        example: `Inject 6 (T+55 min)
  The NAS backups from Sunday night are encrypted. The weekly offline
  copy from the previous Wednesday is intact but has never been
  restore-tested.

Discussion
  Eradication
  - Reimage FRONT-03 and the two clinic PCs from a known good image
  - Reset all passwords, starting with admin and service accounts
  - Remove the malicious mail from every mailbox, block the sender
  Recovery
  - Restore order: 1. patient records  2. scheduling  3. billing
  - Data lost: Wednesday night to Monday morning. Is that within the RPO?
  - Time to restore vs the RTO management expects
  - What must be true before a system reconnects to the network?`,
        checklist: [
          { id: 's5-c1', text: 'Eradication actions are listed separately from recovery actions' },
          { id: 's5-c2', text: 'A restore priority order is agreed and the expected data loss is compared with the RPO' },
          { id: 's5-c3', text: 'Criteria for returning a system to production are written down' },
        ],
      },
      {
        id: 's6',
        title: 'Lessons learned: write the after-action report',
        instructions: [
          'Hold a short review while memories are fresh: what worked, what was slow or unclear, and what was missing altogether.',
          'Turn each gap into an action with an owner and a due date, and feed the results back into preparation. That loop is the point of the final phase.',
          'Keep the tone blameless. The exercise tests the plan, not the people.',
        ],
        example: `AFTER-ACTION REPORT
1. Scenario summary and participants
2. Timeline (from the scribe log)
3. What went well
4. Gaps and root causes

Gap                                Action                              Owner     Due
Backups never restore-tested       Quarterly restore test, documented  IT lead   30 days
NAS reachable with user account    Separate backup credentials,        IT lead   14 days
                                   immutable or offline copy
No out-of-band contact method      Printed call tree, group chat       Inc. lead 7 days
Staff opened invoice attachment    Phishing simulation and training    Comms     60 days
Unsure about notification duties   Legal review, add to IR plan        Mgmt      30 days

5. Updates required to the incident response plan
6. Date of next exercise`,
        checklist: [
          { id: 's6-c1', text: 'The report contains a timeline built from the timestamped scribe log' },
          { id: 's6-c2', text: 'At least five gaps are listed, each with an action, owner and due date' },
          { id: 's6-c3', text: 'Specific updates to the incident response plan are identified' },
          { id: 's6-c4', text: 'A date for the next exercise is set' },
        ],
      },
    ],
    verification: [
      {
        id: 'v1',
        prompt: 'Which sequence matches the SY0-701 incident response process?',
        options: [
          'Detection, Preparation, Containment, Analysis, Recovery, Eradication, Lessons learned',
          'Preparation, Analysis, Detection, Eradication, Containment, Recovery, Lessons learned',
          'Preparation, Detection, Analysis, Containment, Eradication, Recovery, Lessons learned',
          'Preparation, Detection, Containment, Recovery, Analysis, Eradication, Lessons learned',
        ],
        answer: 2,
        explanation:
          'The process is preparation, detection, analysis, containment, eradication, recovery, lessons learned. Options that put recovery before eradication are wrong because restoring onto a system that still holds the threat invites reinfection.',
      },
      {
        id: 'v2',
        prompt:
          'Ransomware is actively encrypting files on one workstation. According to the process, what should happen before reimaging it?',
        options: [
          'Contain it by isolating the workstation from the network',
          'Restore its files from the most recent backup',
          'Hold the lessons learned meeting',
          'Pay the ransom to obtain the decryption key',
        ],
        answer: 0,
        explanation:
          'Containment limits the spread and comes before eradication and recovery. Restoring from backup first is the tempting answer, but the threat is still present and the restored files would be encrypted again.',
      },
      {
        id: 'v3',
        prompt:
          'An analyst must collect evidence from the infected workstation. Following the order of volatility, which is collected first?',
        options: [
          'A full image of the hard disk',
          'Archived backups on offline media',
          'Printed copies of the firewall configuration',
          'Contents of memory (RAM) and running processes',
        ],
        answer: 3,
        explanation:
          'Evidence is collected from most volatile to least, and memory is lost the moment power is removed. Disk contents persist, so imaging the disk can wait until volatile data is captured.',
      },
      {
        id: 'v4',
        prompt: 'What is the purpose of a chain of custody record?',
        options: [
          'To list the steps for restoring systems in priority order',
          'To document who handled each piece of evidence and when, so its integrity can be shown',
          'To rank incidents by severity',
          'To prove that backups were encrypted',
        ],
        answer: 1,
        explanation:
          'Chain of custody tracks every transfer of evidence so it can be shown to be untampered and remain admissible. It is a record about evidence handling and has nothing to do with restore order.',
      },
      {
        id: 'v5',
        prompt: 'Which statement best describes a tabletop exercise?',
        options: [
          'A live failover of production systems to the recovery site',
          'A penetration test carried out by an external red team',
          'A discussion-based walk-through of a scenario that tests plans and roles without touching systems',
          'An automated vulnerability scan of incident response tools',
        ],
        answer: 2,
        explanation:
          'A tabletop is a talk-through of a scenario to check that plans, roles and communication work. A failover test moves real workloads and carries operational risk, which a tabletop avoids.',
      },
    ],
  },
  {
    id: 'proj-risk-register',
    title: 'Risk Register for a Small Business',
    domain: 5,
    alsoCovers: [1],
    summary:
      'Build a working risk register for a fictional 12-person accounting firm. You identify assets and threats, score them qualitatively, calculate at least one risk in money terms, and decide how each risk is treated.',
    deliverable:
      'A risk register spreadsheet with asset inventory, at least eight scored risks, one worked SLE/ARO/ALE calculation with a cost-benefit check, treatment decisions, owners and residual risk ratings.',
    estimatedMinutes: 100,
    relatedLabs: ['lab-risk-quant'],
    steps: [
      {
        id: 's1',
        title: 'Set the context and list the assets',
        instructions: [
          'Describe the business in a few lines and list what it depends on: data, systems, people and services. You cannot assess risk to something you have not identified.',
          'Give each asset an owner and a rough value, including what it would cost the firm to lose it for a week.',
          'Note which assets hold client financial data, because confidentiality matters most there.',
        ],
        example: `Business  Maple Ledger Accounting (fictional): 12 staff, one office,
          client tax and payroll work, busiest January to April.

ID   Asset                      Owner            Holds client data  Est. value
A1   Client tax records (data)  Managing partner Yes                $120,000
A2   File server / NAS          Office manager   Yes                $40,000
A3   12 staff laptops           Office manager   Yes                $2,500 each
A4   Cloud accounting software  Managing partner Yes                Subscription
A5   Email and calendar         Office manager   Yes                Subscription
A6   Office internet and Wi-Fi  Office manager   No                 $1,000`,
        checklist: [
          { id: 's1-c1', text: 'The asset inventory has at least six assets, each with an ID, owner and estimated value' },
          { id: 's1-c2', text: 'Assets holding client data are flagged' },
        ],
      },
      {
        id: 's2',
        title: 'Identify threats and vulnerabilities',
        instructions: [
          'For each asset, ask what could go wrong (the threat) and what weakness would let it happen (the vulnerability).',
          'Write each risk as a single statement that links the two to a consequence. A risk exists only where a threat can act on a vulnerability.',
          'Aim for at least eight risks covering people, technology, physical events and third parties.',
        ],
        example: `ID   Asset  Risk statement
R1   A2     Ransomware (threat) encrypts the file server because backups are
            online-only (vulnerability), halting client work in tax season.
R2   A3     A laptop is lost or stolen without disk encryption, exposing
            client records.
R3   A5     A phishing email captures a partner's password (no MFA), leading
            to fraudulent payment requests.
R4   A4     The cloud accounting vendor has an outage with no agreed SLA.
R5   A1     A departing employee copies client files to personal storage.
R6   A2     Fire or water damage destroys the server and on-site backups.
R7   A6     Default router credentials allow outside access to the network.
R8   A3     Unpatched laptops are compromised by a known vulnerability.`,
        checklist: [
          { id: 's2-c1', text: 'At least eight risks are listed, each naming an asset, a threat and a vulnerability' },
          { id: 's2-c2', text: 'The list includes at least one people, one technical, one physical and one third-party risk' },
          { id: 's2-c3', text: 'Each risk statement includes the business consequence' },
        ],
      },
      {
        id: 's3',
        title: 'Score likelihood and impact qualitatively',
        instructions: [
          'Define a 1 to 5 scale for likelihood and for impact, with a short description for each level so scoring is consistent.',
          'Score every risk and multiply the two numbers to get an inherent risk score, meaning the risk before any new controls.',
          'Sort by score. Qualitative analysis is quick and subjective, and it is how most risks get prioritized.',
        ],
        example: `Likelihood  1 Rare (10+ yrs)  2 Unlikely  3 Possible (every 2-3 yrs)  4 Likely (yearly)  5 Almost certain
Impact      1 Negligible  2 Minor (<$1k)  3 Moderate (<$10k)  4 Major (<$50k)  5 Severe (>$50k or licence at risk)

Score bands: 1-5 Low | 6-12 Medium | 15-25 High

ID   Risk                      Likelihood  Impact  Score  Rating
R3   Partner mailbox phished   4           4       16     High
R1   Ransomware on server      3           5       15     High
R2   Laptop lost, unencrypted  4           3       12     Medium
R8   Unpatched laptops         3           3       9      Medium
R6   Fire or water damage      1           5       5      Low`,
        checklist: [
          { id: 's3-c1', text: 'Likelihood and impact scales each have five levels with written definitions' },
          { id: 's3-c2', text: 'Every risk has a likelihood, impact, score and rating' },
          { id: 's3-c3', text: 'The register is sorted from highest score to lowest' },
        ],
      },
      {
        id: 's4',
        title: 'Calculate one risk quantitatively',
        instructions: [
          'Pick a high-rated risk and put numbers on it. Single loss expectancy (SLE) is asset value times exposure factor. Annualized loss expectancy (ALE) is SLE times the annualized rate of occurrence (ARO).',
          'Then model a control: recalculate ALE with the control in place and compare the yearly saving with the yearly cost of the control.',
          'Quantitative analysis gives management a money figure to weigh against the cost of a control. State your assumptions, because the inputs are estimates.',
        ],
        example: `R1 Ransomware on the file server
  Asset value (AV)            $40,000
  Exposure factor (EF)        50%  (half the value lost per event)
  SLE = AV x EF               $40,000 x 0.50 = $20,000
  ARO                         0.2  (once every five years)
  ALE = SLE x ARO             $20,000 x 0.2  = $4,000 per year

Proposed control: offline/immutable backup, cost $1,200 per year
  New EF                      10%  (fast restore, little lost)
  New SLE                     $40,000 x 0.10 = $4,000
  New ALE                     $4,000 x 0.2   = $800 per year

Value of control = ALE before - ALE after - annual cost
                 = $4,000 - $800 - $1,200 = $2,000 per year (worth doing)`,
        checklist: [
          { id: 's4-c1', text: 'AV, EF, SLE, ARO and ALE are shown for one risk with the arithmetic written out' },
          { id: 's4-c2', text: 'ALE is recalculated with a proposed control and compared with the control cost' },
          { id: 's4-c3', text: 'The assumptions behind EF and ARO are stated in a note' },
        ],
      },
      {
        id: 's5',
        title: 'Choose a treatment and assign an owner',
        instructions: [
          'For each risk choose one strategy: mitigate (add controls), transfer (insurance or contract), avoid (stop the activity) or accept (document and live with it).',
          'Name a risk owner, meaning a person with the authority to act, and set a target date. A risk without an owner does not get treated.',
          'Check each decision against the appetite of the firm. For example, the partners may accept low risks and require action on anything rated high.',
        ],
        example: `Risk appetite statement: "We accept Low risks. Medium risks need a plan
within 90 days. High risks need action within 30 days."

ID   Rating  Treatment  Action                                      Owner             Due
R3   High    Mitigate   Enforce MFA on email, payment call-back      Managing partner  30 days
R1   High    Mitigate   Offline/immutable backup, restore test       Office manager    30 days
R1   High    Transfer   Add cyber insurance for remaining loss       Managing partner  60 days
R2   Medium  Mitigate   Full-disk encryption on all laptops          Office manager    45 days
R4   Medium  Transfer   Negotiate SLA with vendor, export data weekly Managing partner 90 days
R5   Medium  Mitigate   Offboarding checklist, disable cloud sync    Office manager    60 days
R6   Low     Accept     Documented acceptance, reviewed yearly       Managing partner  n/a
R7   Medium  Mitigate   Change router credentials, disable remote    Office manager    7 days
             admin`,
        checklist: [
          { id: 's5-c1', text: 'Every risk has exactly one named owner and a treatment strategy' },
          { id: 's5-c2', text: 'At least three different treatment strategies are used across the register' },
          { id: 's5-c3', text: 'Each accepted risk has a written justification and a review date' },
        ],
      },
      {
        id: 's6',
        title: 'Record residual risk and plan the review',
        instructions: [
          'Re-score each risk assuming the treatment is in place. What remains is the residual risk, and it should fall within the appetite of the firm.',
          'Where residual risk is still too high, add another control or have the owner formally accept it.',
          'Add a review date and one or two key risk indicators to watch. A register is a living document that is revisited on a schedule and after any significant change.',
        ],
        example: `ID   Inherent (L x I)  Treatment summary        Residual (L x I)  Within appetite?
R3   4 x 4 = 16 High   MFA, call-back check     2 x 4 = 8 Medium  Yes, with 90-day plan
R1   3 x 5 = 15 High   Offline backup, insurer  3 x 2 = 6 Medium  Yes
R2   4 x 3 = 12 Medium Disk encryption          4 x 1 = 4 Low     Yes
R6   1 x 5 = 5  Low    Accepted                 1 x 5 = 5 Low     Yes

Key risk indicators
  - Phishing simulation click rate (target: under 5%)
  - Days since last successful restore test (target: under 90)

Register review: quarterly, and after any incident or major change.`,
        checklist: [
          { id: 's6-c1', text: 'Every risk shows both an inherent and a residual score' },
          { id: 's6-c2', text: 'Each residual score is checked against the stated risk appetite' },
          { id: 's6-c3', text: 'At least two key risk indicators and a review schedule are recorded' },
        ],
      },
    ],
    verification: [
      {
        id: 'v1',
        prompt:
          'A firm laptop is valued at $2,500 and a loss destroys its full value (EF 100%). The firm expects to lose two laptops per year. What is the ALE?',
        options: [
          '$1,250',
          '$5,000',
          '$2,500',
          '$2,502',
        ],
        answer: 1,
        explanation:
          'SLE = $2,500 x 1.0 = $2,500, and ALE = SLE x ARO = $2,500 x 2 = $5,000. The $2,500 figure is the SLE, the cost of one loss, which is the common mix-up.',
      },
      {
        id: 'v2',
        prompt:
          'A database is valued at $80,000. A breach is expected to destroy 25% of its value and to occur once every four years. What are the SLE and ALE?',
        options: [
          'SLE $80,000 and ALE $20,000',
          'SLE $20,000 and ALE $80,000',
          'SLE $5,000 and ALE $20,000',
          'SLE $20,000 and ALE $5,000',
        ],
        answer: 3,
        explanation:
          'SLE = $80,000 x 0.25 = $20,000. Once every four years is an ARO of 0.25, so ALE = $20,000 x 0.25 = $5,000. Using 4 instead of 0.25 for the ARO gives the wrong $80,000 figure.',
      },
      {
        id: 'v3',
        prompt:
          'The firm buys cyber insurance to cover the remaining cost of a ransomware event. Which risk treatment is this?',
        options: [
          'Transfer',
          'Avoid',
          'Mitigate',
          'Accept',
        ],
        answer: 0,
        explanation:
          'Insurance shifts the financial impact to a third party, which is risk transference. It does not reduce the likelihood of the event, so it is not mitigation.',
      },
      {
        id: 'v4',
        prompt:
          'After enabling MFA, the phishing risk drops from a score of 16 to 8. What is the score of 8 called?',
        options: [
          'Inherent risk',
          'Risk appetite',
          'Residual risk',
          'Exposure factor',
        ],
        answer: 2,
        explanation:
          'Residual risk is what remains after controls are applied. Inherent risk is the level before controls, which here was 16.',
      },
      {
        id: 'v5',
        prompt:
          'The partners decide to stop storing client files on staff laptops altogether, so a lost laptop can no longer expose records. Which strategy is this?',
        options: [
          'Transfer, because the data moves to a server',
          'Avoid, because the risky activity is eliminated',
          'Accept, because no new control was purchased',
          'Mitigate, because the likelihood is reduced slightly',
        ],
        answer: 1,
        explanation:
          'Avoidance removes the risk by ceasing the activity that creates it. Mitigation would keep the data on laptops and reduce the risk with a control such as disk encryption.',
      },
    ],
  },
];
