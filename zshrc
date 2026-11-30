# for ZSH

[ -f /etc/zsh/zshrc.default.inc.zsh ] && source /etc/zsh/zshrc.default.inc.zsh

export HOSTNAME=${HOST%%.*}

case "$OSTYPE" in
  darwin*)
    # homebrew/brew init
    [[ -x /usr/local/bin/brew ]] && eval $(/usr/local/bin/brew shellenv)
    [[ -x /opt/homebrew/bin/brew ]] && eval $(/opt/homebrew/bin/brew shellenv)

    # JAVA
    export JAVA_HOME=/Library/Java/JavaVirtualMachines/openjdk-21.jdk/Contents/Home/

    # k9s and k8s settings
    export K9S_CONFIG_DIR="$HOME/.config/k9s"

    # PATH setup for macOS
    export PATH="${HOME}/.local/bin:${HOME}/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH}"
    # Swift
    export PATH=/Library/Developer/Toolchains/swift-latest.xctoolchain/usr/bin:"${PATH}"

    export PATH="$PATH:$HOME/.rvm/bin" # Add RVM to PATH for scripting

    # for coreutils gnubin
    export PATH=/opt/homebrew/opt/coreutils/libexec/gnubin:$PATH
  ;;
  linux*)
    # PATH setup for linux
    export PATH="${HOME}/.local/bin:${HOME}/bin:${PATH}"
  ;;
esac

# Path to oh-my-zsh install/customizations if present
if [ ! -f ~/.oh-my-zsh/oh-my-zsh.sh ]; then
  ln -s ~/dotfiles/oh-my-zsh ~/.oh-my-zsh
fi
export ZSH=~/.oh-my-zsh

ZSH_THEME="wintermute"

DISABLE_AUTO_UPDATE="true"

plugins=(git)

# User configuration
source $ZSH/oh-my-zsh.sh

# Load all custom zshrc configurations from custom/zshrc
for zshrc_file ($ZSH_CUSTOM/zshrc/*.zsh(N)); do
  source $zshrc_file
done
unset zshrc_file

# Preferred editor for local and remote sessions
export EDITOR='vim'

# Key bindings
# Skip forward/back a word with opt-arrow
bindkey '[C' forward-word
bindkey '[D' backward-word

bindkey '^X^W' backward-kill-line

# golang
export GOPATH=~/go
export PATH=$PATH:$GOPATH/bin

alias mvim='mvim --remote'
alias vi='vim'

# Python
if command -v pyenv >/dev/null 2>&1; then
  export PYENV_ROOT="$HOME/.pyenv"
  [[ -d $PYENV_ROOT/bin ]] && export PATH="$PYENV_ROOT/bin:$PATH"
  eval "$(pyenv init - zsh)"
fi

# Nix
if [ -e ~/.nix-profile/etc/profile.d/nix.sh ]; then . ~/.nix-profile/etc/profile.d/nix.sh; fi # added by Nix installer

# Shopify dev tool (when installed/used by projects)
[ -f /opt/dev/dev.sh ] && source /opt/dev/dev.sh

# NVM
export NVM_DIR="$HOME/.nvm"
[ -s "/opt/homebrew/opt/nvm/nvm.sh" ] && \. "/opt/homebrew/opt/nvm/nvm.sh"
[ -s "/opt/homebrew/opt/nvm/etc/bash_completion.d/nvm" ] && \. "/opt/homebrew/opt/nvm/etc/bash_completion.d/nvm"

# pipx: Created by `pipx` on 2024-09-23 20:39:03
export PATH="$PATH:$HOME/.local/bin"

# Google Cloud SDK: The next line updates PATH for the Google Cloud SDK.
if [ -f "$HOME/google-cloud-sdk/path.zsh.inc" ]; then . "$HOME/google-cloud-sdk/path.zsh.inc"; fi

# Google Cloud SDK: The next line enables shell command completion for gcloud.
if [ -f "$HOME/google-cloud-sdk/completion.zsh.inc" ]; then . "$HOME/google-cloud-sdk/completion.zsh.inc"; fi

# k9s
if [ -f '/opt/homebrew/bin/k9s' ]; then
  K9S_CONFIG_DIR=~/.config/k9s
fi
# The following lines have been added by Docker Desktop to enable Docker CLI completions.
fpath=($HOME/.docker/completions $fpath)
autoload -Uz compinit
compinit
# End of Docker CLI completions
eval "$(mise activate zsh)"
